"""What a monthly value report says and how each number is made (docs/VALUE_REPORT.md). No database here.

A report covers one calendar month in Europe/Sofia. Every metric carries its state, unit, source, the days that were
watched, the date of its newest record and, where it is a share, its numerator and denominator:

* `measured`: the whole month was watched by the named source;
* `partial`: something is known, but not for the whole month or not from a declared source (`reason` says why);
* `not_measured`: nobody watched. The value is empty, never zero: no incidents and no monitoring are different things;
* `no_denominator`: watched, but there was nothing to divide by.

Availability exists only with a named source and the minutes it observed, and it is rounded down, so a month with a
lost minute never reads 100%. Amounts are never converted between currencies. The same facts always give the same
report: `fingerprint()` is what makes a regeneration visible or harmless.

Execution records are deleted after a while. A correction made after that repeats the run numbers of the approved
version (`reported_runs`) instead of counting what is left.
"""

from __future__ import annotations

import hashlib
import json
import re
from calendar import monthrange
from collections import defaultdict
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from decimal import ROUND_DOWN, ROUND_HALF_UP, Decimal
from typing import Annotated, Literal
from zoneinfo import ZoneInfo

from pydantic import AfterValidator, BaseModel, Field, model_validator
from pydantic_core import PydanticCustomError

from app.ops.workflows import sanitize
from app.schemas import StrictModel

ZONE = ZoneInfo("Europe/Sofia")
PERIOD = re.compile(r"^20\d{2}-(0[1-9]|1[0-2])$")

State = Literal["measured", "partial", "not_measured", "no_denominator"]
Reason = Literal[
    "no_source",
    "zero_denominator",
    "partial_coverage",
    "coverage_unknown",
    "missing_rates",
    "mixed_currencies",
    "retention",
    "module_off",
    "month_open",
]
#: In the order the page shows them. The web texts define each key (i18n/value-report.ts, checked by a test).
METRICS = (
    "tasks_done",
    "incidents",
    "incidents_resolved",
    "incidents_open_at_end",
    "time_to_resolve",
    "availability",
    "changes_released",
    "checks_passed",
    "ai_runs",
    "ai_success_rate",
    "ai_failures",
    "human_reviews",
    "human_rejections",
    "ai_cost_total",
    "cost_per_success",
    "support_cost",
)


# --------------------------------------------------------------------------- the month


@dataclass(frozen=True)
class Month:
    period: str

    @property
    def first(self) -> date:
        year, month = self.period.split("-")
        return date(int(year), int(month), 1)

    @property
    def last(self) -> date:
        return self.first.replace(day=monthrange(self.first.year, self.first.month)[1])

    @property
    def start(self) -> datetime:
        return datetime(self.first.year, self.first.month, 1, tzinfo=ZONE)

    @property
    def end(self) -> datetime:
        """The first moment after the month (January after December)."""
        after = self.last + timedelta(days=1)
        return datetime(after.year, after.month, 1, tzinfo=ZONE)

    @property
    def minutes(self) -> int:
        """Real minutes: the two months with a clock change are an hour shorter or longer."""
        return int((self.end.timestamp() - self.start.timestamp()) // 60)

    def contains(self, at: datetime | None) -> bool:
        return at is not None and self.start <= at < self.end

    def finished(self, now: datetime) -> bool:
        return now >= self.end


def month_of(period: str) -> Month:
    if not PERIOD.match(period):
        raise ValueError("period")
    return Month(period)


# --------------------------------------------------------------------------- what staff enter

Line = Annotated[str, Field(min_length=3, max_length=300), AfterValidator(sanitize)]
Name = Annotated[str, Field(min_length=3, max_length=160), AfterValidator(sanitize)]
Ref = Annotated[str, Field(min_length=1, max_length=40, pattern=r"^[A-Za-z0-9._:#/-]+$")]


class Coverage(StrictModel):
    """Who watched and for which days. Without it a month with no records says nothing."""

    source: Name
    from_day: int = Field(default=1, ge=1, le=31)
    to_day: int = Field(ge=1, le=31)

    @model_validator(mode="after")
    def _order(self) -> Coverage:
        if self.from_day > self.to_day:
            raise PydanticCustomError("report_days", "The first watched day is after the last one.")
        return self


class AvailabilityIn(StrictModel):
    source: Name
    observed_minutes: int = Field(ge=0, le=44_700)
    down_minutes: int = Field(ge=0, le=44_700)
    checked_at: datetime

    @model_validator(mode="after")
    def _within(self) -> AvailabilityIn:
        if self.down_minutes > self.observed_minutes:
            raise PydanticCustomError("report_minutes", "The lost minutes are more than the observed ones.")
        if self.checked_at.tzinfo is None:
            raise PydanticCustomError("ops_timezone", "Timestamps need a time zone.")
        return self


class TaskIn(StrictModel):
    ref: Ref
    title: Name
    done_on: date


class CheckIn(StrictModel):
    ref: Ref
    title: Name
    passed: bool
    checked_on: date


class CostIn(StrictModel):
    ref: Ref
    title: Name
    amount: Decimal = Field(ge=0, le=Decimal("1000000"), decimal_places=2)
    currency: str = Field(pattern=r"^[A-Z]{3}$")


class HumanReviewIn(StrictModel):
    """AI results a person looked at."""

    source: Name
    reviewed: int = Field(ge=0, le=10_000_000)
    rejected: int = Field(ge=0, le=10_000_000)

    @model_validator(mode="after")
    def _within(self) -> HumanReviewIn:
        if self.rejected > self.reviewed:
            raise PydanticCustomError("report_reviews", "More results were rejected than reviewed.")
        return self


class ReportInputs(StrictModel):
    """What the systems do not record. A list that is None was not filled in; an empty list means "none"."""

    incident_monitoring: Coverage | None = None
    run_monitoring: Coverage | None = None
    availability: AvailabilityIn | None = None
    tasks: Annotated[list[TaskIn], Field(max_length=200)] | None = None
    checks: Annotated[list[CheckIn], Field(max_length=100)] | None = None
    support_costs: Annotated[list[CostIn], Field(max_length=50)] | None = None
    human_review: HumanReviewIn | None = None
    next_actions: Annotated[list[Line], Field(max_length=10)] = Field(default_factory=list)
    limitations: Annotated[list[Line], Field(max_length=10)] = Field(default_factory=list)


def outside(inputs: ReportInputs, month: Month) -> str | None:
    """The first thing staff entered that does not belong to this month."""
    for item in inputs.tasks or []:
        if not month.first <= item.done_on <= month.last:
            return item.ref
    for check in inputs.checks or []:
        if not month.first <= check.checked_on <= month.last:
            return check.ref
    for coverage in (inputs.incident_monitoring, inputs.run_monitoring):
        if coverage is not None and coverage.to_day > month.last.day:
            return coverage.source
    if inputs.availability is not None and inputs.availability.observed_minutes > month.minutes:
        return inputs.availability.source
    return None


# --------------------------------------------------------------------------- facts from the records


@dataclass(frozen=True)
class IncidentFact:
    number: int
    title: str
    severity: str
    detected_at: datetime
    resolved_at: datetime | None
    updated_at: datetime


@dataclass(frozen=True)
class RunFacts:
    total: int = 0
    succeeded: int = 0
    #: Summed estimates per currency, and how many runs have no rate.
    cost: dict[str, Decimal] = field(default_factory=dict)
    unpriced: int = 0
    newest: datetime | None = None

    def plus(self, other: RunFacts) -> RunFacts:
        cost = {currency: self.cost.get(currency, Decimal(0)) for currency in (*self.cost, *other.cost)}
        for currency, amount in other.cost.items():
            cost[currency] += amount
        return RunFacts(
            total=self.total + other.total,
            succeeded=self.succeeded + other.succeeded,
            cost=cost,
            unpriced=self.unpriced + other.unpriced,
            newest=max((at for at in (self.newest, other.newest) if at is not None), default=None),
        )


@dataclass(frozen=True)
class Facts:
    #: None: the module is switched off for this installation.
    incidents: Sequence[IncidentFact] | None = None
    changes_released: Sequence[datetime] | None = None
    runs: RunFacts | None = None
    #: Execution records older than this may already have been deleted.
    runs_kept_from: datetime | None = None
    synthetic: bool = False


def runs_cut(month: Month, facts: Facts) -> bool:
    """Part of the month's execution records may already have been deleted."""
    return facts.runs_kept_from is not None and facts.runs_kept_from > month.start


def too_many_reviews(month: Month, inputs: ReportInputs, facts: Facts) -> bool:
    """More reviewed results than recorded runs: one of the two numbers is wrong, so there is no share to show.

    Not an error once records of the month may have been deleted: then the runs that are left are not all of them."""
    reviewed = inputs.human_review.reviewed if inputs.human_review else 0
    runs = facts.runs
    return runs is not None and runs.total > 0 and reviewed > runs.total and not runs_cut(month, facts)


# --------------------------------------------------------------------------- the report


class Metric(BaseModel):
    key: str
    state: State
    unit: Literal["count", "percent", "minutes", "money"]
    value: Decimal | None = None
    currency: str | None = None
    numerator: Decimal | None = None
    denominator: Decimal | None = None
    source: str | None = None
    covered_from: date | None = None
    covered_to: date | None = None
    # The newest record or check behind the number.
    as_of: date | None = None
    reason: Reason | None = None


class ReportIncident(BaseModel):
    number: int
    title: str
    severity: str
    detected_on: date
    resolved_on: date | None


class ReportTask(BaseModel):
    ref: str
    title: str
    done_on: date


class ReportCheck(BaseModel):
    ref: str
    title: str
    passed: bool
    checked_on: date


class ReportCost(BaseModel):
    ref: str
    title: str
    amount: Decimal
    currency: str


class Payload(BaseModel):
    period: str
    starts_on: date
    ends_on: date
    timezone: str = "Europe/Sofia"
    # False while the month was still running when the numbers were collected. Such a report cannot be approved.
    complete: bool
    # Sample data of a demonstration organisation: the page says so above everything else.
    synthetic: bool
    metrics: list[Metric]
    incidents: list[ReportIncident]
    tasks: list[ReportTask]
    checks: list[ReportCheck]
    support_costs: list[ReportCost]
    next_actions: list[str]
    limitations: list[str]
    # Entries with the reference of an earlier one, counted once.
    duplicates_ignored: int


CHANGE_LOG = "change_log"
STAFF_LIST = "staff_list"
RUN_RECORDS = "run_records"
INCIDENT_LOG = "incident_log"


def _local(at: datetime | None) -> date | None:
    return at.astimezone(ZONE).date() if at else None


def _unique[T: (TaskIn, CheckIn, CostIn)](items: Iterable[T]) -> tuple[list[T], int]:
    """The first entry of each reference; the same event entered twice is one event."""
    kept: dict[str, T] = {}
    repeated = 0
    for item in items:
        if item.ref in kept:
            repeated += 1
        else:
            kept[item.ref] = item
    return list(kept.values()), repeated


def _percent(part: Decimal | int, whole: Decimal | int, rounding: str = ROUND_HALF_UP) -> Decimal:
    return (Decimal(part) * 100 / Decimal(whole)).quantize(Decimal("0.01"), rounding=rounding)


@dataclass(frozen=True)
class _Watch:
    """How well a month was watched, shared by the metrics that rest on the same source."""

    state: State
    reason: Reason | None
    source: str | None
    covered_from: date | None = None
    covered_to: date | None = None
    as_of: date | None = None

    def metric(self, key: str, unit: str, value: Decimal | int | None, **extra: object) -> Metric:
        known = self.state != "not_measured"
        return Metric(
            key=key,
            unit=unit,  # type: ignore[arg-type]
            value=Decimal(value) if known and value is not None else None,
            **{
                "state": self.state,
                "reason": self.reason,
                "source": self.source,
                "covered_from": self.covered_from,
                "covered_to": self.covered_to,
                "as_of": self.as_of,
                **(extra if known else {}),
            },
        )

    def share(self, key: str, part: int, whole: int) -> Metric:
        if self.state != "not_measured" and whole == 0:
            return self.metric(
                key, "percent", None, state="no_denominator", reason="zero_denominator", numerator=0, denominator=0
            )
        value = _percent(part, whole) if whole else None
        return self.metric(key, "percent", value, numerator=part, denominator=whole)


def _watch(month: Month, coverage: Coverage | None, records: int, log: str, newest: datetime | None) -> _Watch:
    if coverage is None:
        if records == 0:
            return _Watch("not_measured", "no_source", None)
        return _Watch("partial", "coverage_unknown", log, as_of=_local(newest))
    first = month.first.replace(day=coverage.from_day)
    last = month.first.replace(day=min(coverage.to_day, month.last.day))
    whole = first == month.first and last == month.last
    return _Watch(
        "measured" if whole else "partial",
        None if whole else "partial_coverage",
        coverage.source,
        first,
        last,
        _local(newest) or last,
    )


def _incidents(month: Month, inputs: ReportInputs, facts: Facts) -> tuple[list[Metric], list[ReportIncident]]:
    if facts.incidents is None:
        off = _Watch("not_measured", "module_off", None)
        return [
            off.metric("incidents", "count", None),
            off.metric("incidents_resolved", "count", None),
            off.metric("incidents_open_at_end", "count", None),
            off.metric("time_to_resolve", "minutes", None),
        ], []
    detected = [i for i in facts.incidents if month.contains(i.detected_at)]
    resolved = [i for i in facts.incidents if month.contains(i.resolved_at)]
    still_open = [
        i
        for i in facts.incidents
        if i.detected_at < month.end and (i.resolved_at is None or i.resolved_at >= month.end)
    ]
    relevant = {i.number: i for i in (*detected, *resolved, *still_open)}
    newest = max((i.updated_at for i in relevant.values()), default=None)
    watch = _watch(month, inputs.incident_monitoring, len(relevant), INCIDENT_LOG, newest)
    minutes = sum(
        (Decimal(int((i.resolved_at - i.detected_at).total_seconds())) / 60 for i in resolved if i.resolved_at),
        Decimal(0),
    )
    if resolved:
        average = watch.metric(
            "time_to_resolve",
            "minutes",
            (minutes / len(resolved)).quantize(Decimal("1"), rounding=ROUND_HALF_UP),
            numerator=minutes.quantize(Decimal("1"), rounding=ROUND_HALF_UP),
            denominator=len(resolved),
        )
    elif watch.state == "not_measured":
        average = watch.metric("time_to_resolve", "minutes", None)
    else:
        average = watch.metric(
            "time_to_resolve",
            "minutes",
            None,
            state="no_denominator",
            reason="zero_denominator",
            numerator=0,
            denominator=0,
        )
    listed = [
        ReportIncident(
            number=i.number,
            title=i.title,
            severity=i.severity,
            detected_on=_local(i.detected_at),
            # A resolution after the month belongs to the next report.
            resolved_on=_local(i.resolved_at) if i.resolved_at is not None and i.resolved_at < month.end else None,
        )
        for i in sorted(relevant.values(), key=lambda i: i.number)
    ]
    return [
        watch.metric("incidents", "count", len(detected)),
        watch.metric("incidents_resolved", "count", len(resolved)),
        watch.metric("incidents_open_at_end", "count", len(still_open)),
        average,
    ], listed


def _availability(month: Month, item: AvailabilityIn | None) -> Metric:
    if item is None:
        return Metric(key="availability", state="not_measured", unit="percent", reason="no_source")
    up = item.observed_minutes - item.down_minutes
    base = {
        "key": "availability",
        "unit": "percent",
        "source": item.source,
        "numerator": up,
        "denominator": item.observed_minutes,
        "as_of": _local(item.checked_at),
    }
    if item.observed_minutes == 0:
        return Metric(**base, state="no_denominator", reason="zero_denominator")
    whole = item.observed_minutes >= month.minutes
    return Metric(
        **base,
        state="measured" if whole else "partial",
        reason=None if whole else "partial_coverage",
        value=_percent(up, item.observed_minutes, ROUND_DOWN),
    )


def _runs(month: Month, inputs: ReportInputs, facts: Facts) -> list[Metric]:
    keys = (
        ("ai_runs", "count"),
        ("ai_success_rate", "percent"),
        ("ai_failures", "count"),
        ("human_reviews", "percent"),
        ("human_rejections", "percent"),
    )
    money = ("ai_cost_total", "cost_per_success")
    runs = facts.runs
    if runs is None:
        watch = _Watch("not_measured", "module_off", None)
    else:
        watch = _watch(month, inputs.run_monitoring, runs.total, RUN_RECORDS, runs.newest)
        kept = facts.runs_kept_from
        if kept is not None and runs_cut(month, facts):
            # Part of the month's records may be gone, whatever was watched at the time.
            gone = kept >= month.end and runs.total == 0
            watch = _Watch(
                "not_measured" if gone else "partial",
                "retention",
                None if gone else watch.source or RUN_RECORDS,
                None if gone else max(watch.covered_from or month.first, _local(kept) or month.first),
                None if gone else watch.covered_to or month.last,
                watch.as_of,
            )
    if runs is None or watch.state == "not_measured":
        return [
            *(watch.metric(key, unit, None) for key, unit in keys),
            *(watch.metric(key, "money", None) for key in money),
        ]
    failed = runs.total - runs.succeeded
    out = [
        watch.metric("ai_runs", "count", runs.total),
        watch.share("ai_success_rate", runs.succeeded, runs.total),
        watch.metric("ai_failures", "count", failed),
    ]
    looked = inputs.human_review
    if looked is None:
        out += [
            Metric(key=key, state="not_measured", unit="percent", reason="no_source")
            for key in ("human_reviews", "human_rejections")
        ]
    else:
        out += [
            share.model_copy(update={"source": looked.source})
            for share in (
                watch.share("human_reviews", looked.reviewed, runs.total),
                watch.share("human_rejections", looked.rejected, looked.reviewed),
            )
        ]
        if looked.reviewed > runs.total > 0:
            # Only when records were deleted: a share of the runs that are left would be more than all of them.
            out[-2] = Metric(key="human_reviews", state="not_measured", unit="percent", reason="retention")
    return [*out, *_run_costs(watch, runs)]


def _run_costs(watch: _Watch, runs: RunFacts) -> list[Metric]:
    if runs.total == 0:
        return [
            watch.metric("ai_cost_total", "money", None, state="no_denominator", reason="zero_denominator"),
            watch.metric("cost_per_success", "money", None, state="no_denominator", reason="zero_denominator"),
        ]
    if not runs.cost:
        return [
            Metric(key=key, state="not_measured", unit="money", reason="missing_rates")
            for key in ("ai_cost_total", "cost_per_success")
        ]
    gap = {"state": "partial", "reason": "missing_rates"} if runs.unpriced else {}
    totals = [
        watch.metric("ai_cost_total", "money", amount, currency=currency, denominator=runs.total - runs.unpriced, **gap)
        for currency, amount in sorted(runs.cost.items())
    ]
    # A price per result needs the price of every run, in one currency.
    if runs.unpriced or len(runs.cost) > 1:
        reason: Reason = "missing_rates" if runs.unpriced else "mixed_currencies"
        return [*totals, Metric(key="cost_per_success", state="not_measured", unit="money", reason=reason)]
    currency, amount = next(iter(runs.cost.items()))
    if runs.succeeded == 0:
        each = watch.metric(
            "cost_per_success",
            "money",
            None,
            state="no_denominator",
            reason="zero_denominator",
            currency=currency,
            numerator=amount,
            denominator=0,
        )
    else:
        each = watch.metric(
            "cost_per_success",
            "money",
            (amount / runs.succeeded).quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP),
            currency=currency,
            numerator=amount,
            denominator=runs.succeeded,
        )
    return [*totals, each]


def _so_far(metric: Metric, today: date) -> Metric:
    """A month that still runs: whatever is known so far is only a part of it."""
    if metric.state != "measured":
        return metric
    covered_to = min(metric.covered_to, today) if metric.covered_to else None
    as_of = min(metric.as_of, today) if metric.as_of else None
    return metric.model_copy(
        update={"state": "partial", "reason": "month_open", "covered_to": covered_to, "as_of": as_of}
    )


def build(month: Month, inputs: ReportInputs, facts: Facts, now: datetime) -> Payload:
    whole = {"covered_from": month.first, "covered_to": month.last}
    tasks, repeated_tasks = _unique(inputs.tasks or [])
    checks, repeated_checks = _unique(inputs.checks or [])
    costs, repeated_costs = _unique(inputs.support_costs or [])
    incident_metrics, incidents = _incidents(month, inputs, facts)

    if inputs.tasks is None:
        done = Metric(key="tasks_done", state="not_measured", unit="count", reason="no_source")
    else:
        newest = max((t.done_on for t in tasks), default=None)
        done = Metric(
            key="tasks_done",
            state="measured",
            unit="count",
            value=len(tasks),
            source=STAFF_LIST,
            as_of=newest or month.last,
            **whole,
        )

    if facts.changes_released is None:
        changes = Metric(key="changes_released", state="not_measured", unit="count", reason="module_off")
    else:
        released = [at for at in facts.changes_released if month.contains(at)]
        changes = Metric(
            key="changes_released",
            state="measured",
            unit="count",
            value=len(released),
            source=CHANGE_LOG,
            as_of=_local(max(released, default=None)) or month.last,
            **whole,
        )

    if inputs.checks is None:
        passed = Metric(key="checks_passed", state="not_measured", unit="percent", reason="no_source")
    else:
        watch = _Watch(
            "measured",
            None,
            STAFF_LIST,
            month.first,
            month.last,
            max((c.checked_on for c in checks), default=month.last),
        )
        passed = watch.share("checks_passed", sum(1 for c in checks if c.passed), len(checks))

    if inputs.support_costs is None:
        support = [Metric(key="support_cost", state="not_measured", unit="money", reason="no_source")]
    else:
        sums: dict[str, Decimal] = defaultdict(lambda: Decimal(0))
        for cost in costs:
            sums[cost.currency] += cost.amount
        support = [
            Metric(
                key="support_cost",
                state="measured",
                unit="money",
                value=amount,
                currency=currency,
                source=STAFF_LIST,
                as_of=month.last,
                **whole,
            )
            for currency, amount in sorted((sums or {"EUR": Decimal(0)}).items())
        ]

    metrics = [
        done,
        *incident_metrics,
        _availability(month, inputs.availability),
        changes,
        passed,
        *_runs(month, inputs, facts),
        *support,
    ]
    complete = month.finished(now)
    return Payload(
        period=month.period,
        starts_on=month.first,
        ends_on=month.last,
        complete=complete,
        synthetic=facts.synthetic,
        metrics=metrics if complete else [_so_far(metric, _local(now) or month.last) for metric in metrics],
        incidents=incidents,
        tasks=[ReportTask(**t.model_dump()) for t in sorted(tasks, key=lambda t: (t.done_on, t.ref))],
        checks=[ReportCheck(**c.model_dump()) for c in sorted(checks, key=lambda c: (c.checked_on, c.ref))],
        support_costs=[ReportCost(**c.model_dump()) for c in costs],
        next_actions=inputs.next_actions,
        limitations=inputs.limitations,
        duplicates_ignored=repeated_tasks + repeated_checks + repeated_costs,
    )


def _midday(day: date) -> datetime:
    return datetime(day.year, day.month, day.day, 12, tzinfo=ZONE)


def reported_runs(payload: Payload) -> tuple[RunFacts, datetime | None] | None:
    """The run facts an earlier report was made from, and since when its records were kept (None: it had them all).

    None when that report had no run numbers to repeat."""
    runs = next(m for m in payload.metrics if m.key == "ai_runs")
    if runs.state == "not_measured":
        # Nobody watched and nothing was recorded; otherwise the module was off or the records were already gone.
        return (RunFacts(), None) if runs.reason == "no_source" else None
    total = int(runs.value or 0)
    succeeded = next(m for m in payload.metrics if m.key == "ai_success_rate").numerator
    costs = [m for m in payload.metrics if m.key == "ai_cost_total" and m.currency and m.value is not None]
    facts = RunFacts(
        total=total,
        succeeded=int(succeeded or 0),
        cost={m.currency: m.value for m in costs if m.currency and m.value is not None},
        unpriced=total - int(costs[0].denominator or 0) if costs else total,
        newest=_midday(runs.as_of) if total and runs.as_of else None,
    )
    cut = runs.reason == "retention" and runs.covered_from is not None
    return facts, _midday(runs.covered_from) if cut and runs.covered_from else None


def fingerprint(payload: Payload) -> str:
    """Of what the report says. `covered_from` is left out: once records are being deleted it moves every day although
    no record changed, and otherwise it repeats the inputs, which are stored and compared on their own."""
    data = payload.model_dump(mode="json")
    for metric in data["metrics"]:
        del metric["covered_from"]
    body = json.dumps(data, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    return hashlib.sha256(body.encode()).hexdigest()
