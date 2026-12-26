"""Monthly value reports (docs/VALUE_REPORT.md): the numbers against hand calculations, then preparing, approving and
correcting them, and what the client of the right organisation may read.

`fixtures/value-report.example.json` is the invented example of the public page. It is produced by the same function
from `EXAMPLE` below; the web keeps an identical copy. After a wanted change: UPDATE_VALUE_REPORT_EXAMPLE=1.
"""

from __future__ import annotations

import json
import os
import re
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from pathlib import Path
from zoneinfo import ZoneInfo

import pytest
from pydantic import ValidationError
from sqlalchemy import func, select, text
from sqlalchemy.exc import DBAPIError

from app.config import Settings, get_settings
from app.models import AuditLog, OpsOrganization, OpsRole
from app.ops import observability
from app.ops import value_report as vr
from app.ops.models import OpsIncident, OpsRateCard, OpsRun, OpsValueReport, PortalUser
from tests.test_ops_portal import add_member, base, login
from tests.test_portal import activate, signed_in

SOFIA = ZoneInfo("Europe/Sofia")
FIXTURE = Path(__file__).parent / "fixtures" / "value-report.example.json"
NOVEMBER = vr.month_of("2026-11")
AFTER = datetime(2026, 12, 3, 9, 0, tzinfo=UTC)


def at(day: int, hour: int = 12, minute: int = 0, month: int = 11, year: int = 2026) -> datetime:
    return datetime(year, month, day, hour, minute, tzinfo=SOFIA)


def incident(number: int, detected: datetime, resolved: datetime | None = None, title: str = "Бавни отговори"):
    return vr.IncidentFact(number, title, "sev3", detected, resolved, resolved or detected)


def build(inputs: dict | None = None, month: vr.Month = NOVEMBER, now: datetime = AFTER, **facts) -> vr.Payload:
    facts = {"incidents": [], "changes_released": [], "runs": vr.RunFacts(), **facts}
    return vr.build(month, vr.ReportInputs.model_validate(inputs or {}), vr.Facts(**facts), now)


def metric(payload: vr.Payload, key: str) -> vr.Metric:
    (found,) = [m for m in payload.metrics if m.key == key]
    return found


WATCH = {"source": "Проверка на всеки 5 минути", "to_day": 30}

# --------------------------------------------------------------------------- a month calculated by hand

TEXTS = {
    "bg": {
        "monitoring": "Примерна система за наблюдение",
        "review": "Примерен дневник на проверките от човек",
        "tasks": ["Обновени отговори за доставка", "Добавен въпрос за връщане", "Обновена библиотека", "Месечен архив"],
        "checks": ["Възстановяване от архив", "Формата за запитване работи", "Права за достъп", "Счупени връзки"],
        "incidents": ["Бавни отговори на асистента", "Формата не изпращаше запитвания"],
        "next": ["Повторна проверка за счупени връзки", "Преглед на трите отхвърлени отговора"],
        "limits": ["Два дни от месеца не са наблюдавани.", "Разходите за поддръжка не са въведени за този месец."],
    },
    "en": {
        "monitoring": "Example monitoring system",
        "review": "Example log of human checks",
        "tasks": ["Updated delivery answers", "Added a question about returns", "Updated library", "Monthly backup"],
        "checks": ["Restore from a backup", "The enquiry form works", "Access rights", "Broken links"],
        "incidents": ["Slow assistant answers", "The form did not send enquiries"],
        "next": ["Repeat the broken links check", "Review the three rejected answers"],
        "limits": ["Two days of the month were not monitored.", "Support costs were not entered for this month."],
    },
}


def example(locale: str) -> vr.Payload:
    words = TEXTS[locale]
    inputs = {
        "incident_monitoring": {"source": words["monitoring"], "to_day": 30},
        "run_monitoring": {"source": words["monitoring"], "to_day": 30},
        # 28 of 30 days: 28 * 1440 observed minutes, 54 of them lost.
        "availability": {
            "source": words["monitoring"],
            "observed_minutes": 40_320,
            "down_minutes": 54,
            "checked_at": "2026-11-30T21:00:00+02:00",
        },
        "tasks": [
            {"ref": f"T-{n + 1}", "title": title, "done_on": f"2026-11-{day:02}"}
            for n, (title, day) in enumerate(zip(words["tasks"], (5, 12, 19, 26), strict=True))
        ],
        "checks": [
            {"ref": f"C-{n + 1}", "title": title, "passed": n != 3, "checked_on": "2026-11-27"}
            for n, title in enumerate(words["checks"])
        ],
        "human_review": {"source": words["review"], "reviewed": 40, "rejected": 3},
        "next_actions": words["next"],
        "limitations": words["limits"],
    }
    return build(
        inputs,
        incidents=[
            incident(1, at(4, 10), at(4, 11, 30), words["incidents"][0]),
            incident(2, at(18, 14), at(18, 14, 50), words["incidents"][1]),
        ],
        changes_released=[at(19, 16)],
        runs=vr.RunFacts(total=200, succeeded=190, cost={"EUR": Decimal("3.8000")}, newest=at(30, 18)),
        synthetic=True,
    )


#: (value, numerator, denominator), worked out on paper from the numbers above.
BY_HAND = {
    "tasks_done": ("4", None, None),
    "incidents": ("2", None, None),
    "incidents_resolved": ("2", None, None),
    "incidents_open_at_end": ("0", None, None),
    "time_to_resolve": ("70", "140", "2"),  # (90 + 50) / 2
    "availability": ("99.86", "40266", "40320"),  # 99.8660…, rounded down
    "changes_released": ("1", None, None),
    "checks_passed": ("75.00", "3", "4"),
    "ai_runs": ("200", None, None),
    "ai_success_rate": ("95.00", "190", "200"),
    "ai_failures": ("10", None, None),
    "human_reviews": ("20.00", "40", "200"),
    "human_rejections": ("7.50", "3", "40"),
    "ai_cost_total": ("3.8", None, "200"),
    "cost_per_success": ("0.02", "3.8", "190"),
    "support_cost": (None, None, None),
}


def test_the_example_month_matches_the_hand_calculation():
    payload = example("bg")
    assert [m.key for m in payload.metrics] == list(vr.METRICS) == list(BY_HAND)
    for found in payload.metrics:
        expected = tuple(None if n is None else Decimal(n) for n in BY_HAND[found.key])
        assert (found.value, found.numerator, found.denominator) == expected, found.key
        assert found.source or found.state == "not_measured", found.key
        assert (found.currency is None) == (found.unit != "money" or found.state == "not_measured"), found.key
        assert found.as_of or found.state == "not_measured", found.key
    assert (metric(payload, "availability").state, metric(payload, "availability").reason) == (
        "partial",
        "partial_coverage",
    )
    assert (metric(payload, "support_cost").state, metric(payload, "support_cost").reason) == (
        "not_measured",
        "no_source",
    )
    assert payload.complete and payload.synthetic
    assert (payload.starts_on, payload.ends_on) == (date(2026, 11, 1), date(2026, 11, 30))


def test_the_public_example_is_what_the_function_gives():
    now = {locale: example(locale).model_dump(mode="json") for locale in TEXTS}
    if os.environ.get("UPDATE_VALUE_REPORT_EXAMPLE") == "1":
        FIXTURE.write_text(json.dumps(now, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    saved = json.loads(FIXTURE.read_text(encoding="utf-8"))
    assert saved == now
    assert saved["bg"]["synthetic"] is saved["en"]["synthetic"] is True
    assert not re.search("[А-Яа-я]", json.dumps(saved["en"], ensure_ascii=False))


def test_the_same_month_without_sources_says_nothing_was_measured():
    payload = build()
    for found in payload.metrics:
        if found.key == "changes_released":  # the platform records these itself
            assert (found.state, found.value) == ("measured", 0)
        else:
            assert (found.state, found.value, found.numerator, found.reason) == (
                "not_measured",
                None,
                None,
                "no_source",
            ), found.key


# --------------------------------------------------------------------------- nothing happened or nobody looked


@pytest.mark.parametrize(
    "monitoring, facts, state, value, reason",
    [
        (WATCH, [], "measured", 0, None),
        (None, [], "not_measured", None, "no_source"),
        ({**WATCH, "from_day": 10}, [], "partial", 0, "partial_coverage"),
        ({**WATCH, "to_day": 29}, [], "partial", 0, "partial_coverage"),
        # A recorded incident is a fact, but without monitoring there may be more of them.
        (None, [incident(1, at(3))], "partial", 1, "coverage_unknown"),
        (WATCH, None, "not_measured", None, "module_off"),
    ],
)
def test_zero_incidents_and_no_monitoring_are_different(monitoring, facts, state, value, reason):
    found = metric(build({"incident_monitoring": monitoring}, incidents=facts), "incidents")
    assert (found.state, found.value, found.reason) == (state, value, reason)


@pytest.mark.parametrize(
    "observed, down, value, state",
    [
        (43_200, 0, "100.00", "measured"),
        (43_200, 1, "99.99", "measured"),  # 99.9977: rounding up would hide the lost minute
        (43_199, 0, "100.00", "partial"),  # what was observed was up, and the report says it is a part
        (43_200, 43_200, "0.00", "measured"),
        (0, 0, None, "no_denominator"),
    ],
)
def test_availability_needs_observed_minutes_and_rounds_down(observed, down, value, state):
    entry = {"source": "Монитор", "observed_minutes": observed, "down_minutes": down, "checked_at": at(30)}
    found = metric(build({"availability": entry}), "availability")
    assert (found.state, found.value) == (state, None if value is None else Decimal(value))
    assert found.source == "Монитор" and found.denominator == observed


def test_availability_without_a_source_has_no_value():
    found = metric(build({"incident_monitoring": WATCH, "run_monitoring": WATCH}), "availability")
    assert (found.state, found.value, found.source) == ("not_measured", None, None)
    for missing in ({"source": ""}, {"observed_minutes": None}, {"checked_at": "2026-11-30T10:00:00"}):
        entry = {"source": "Монитор", "observed_minutes": 10, "down_minutes": 0, "checked_at": at(30), **missing}
        with pytest.raises(ValidationError):
            vr.ReportInputs.model_validate({"availability": entry})


# --------------------------------------------------------------------------- the edges of a month


@pytest.mark.parametrize(
    "period, first, last, minutes",
    [
        ("2026-12", date(2026, 12, 1), date(2026, 12, 31), 44_640),
        ("2027-01", date(2027, 1, 1), date(2027, 1, 31), 44_640),
        ("2028-02", date(2028, 2, 1), date(2028, 2, 29), 41_760),
        ("2026-03", date(2026, 3, 1), date(2026, 3, 31), 44_580),  # summer time starts
        ("2026-10", date(2026, 10, 1), date(2026, 10, 31), 44_700),  # and ends
    ],
)
def test_months_are_calendar_months_in_sofia(period, first, last, minutes):
    month = vr.month_of(period)
    assert (month.first, month.last, month.minutes) == (first, last, minutes)


def test_an_incident_over_the_new_year_is_split_between_the_two_reports():
    crossing = incident(7, at(31, 23, 30, month=12), at(1, 0, 30, month=1, year=2027))
    watched = {"incident_monitoring": {"source": "Монитор", "to_day": 31}}
    later = datetime(2027, 2, 2, tzinfo=UTC)
    december = build(watched, vr.month_of("2026-12"), later, incidents=[crossing])
    january = build(watched, vr.month_of("2027-01"), later, incidents=[crossing])

    def numbers(payload):
        return [metric(payload, k).value for k in ("incidents", "incidents_resolved", "incidents_open_at_end")]

    assert numbers(december) == [1, 0, 1] and numbers(january) == [0, 1, 0]
    assert december.incidents[0].resolved_on is None and january.incidents[0].resolved_on == date(2027, 1, 1)
    assert metric(december, "time_to_resolve").state == "no_denominator"
    assert metric(january, "time_to_resolve").value == 60
    # 22:30 UTC on 31 December is already January in Sofia.
    utc = [datetime(2026, 12, 31, 22, 30, tzinfo=UTC)]
    assert metric(build(month=vr.month_of("2026-12"), now=later, changes_released=utc), "changes_released").value == 0
    assert metric(build(month=vr.month_of("2027-01"), now=later, changes_released=utc), "changes_released").value == 1


def test_a_running_month_is_never_shown_as_whole():
    payload = build({"incident_monitoring": WATCH, "tasks": []}, now=at(12))
    assert payload.complete is False
    assert {m.state for m in payload.metrics} <= {"partial", "not_measured", "no_denominator"}
    found = metric(payload, "incidents")
    assert (found.reason, found.covered_to) == ("month_open", date(2026, 11, 12))
    assert build({"incident_monitoring": WATCH}, now=NOVEMBER.end).complete is True


def test_an_event_entered_twice_counts_once():
    task = {"ref": "T-1", "title": "Обновена страница", "done_on": "2026-11-05"}
    cost = {"ref": "F-1", "title": "Хостинг", "amount": "10.00", "currency": "EUR"}
    check = {"ref": "C-1", "title": "Архив", "passed": True, "checked_on": "2026-11-05"}
    payload = build(
        {
            "tasks": [task, task, {**task, "ref": "T-2"}],
            "support_costs": [cost, cost],
            "checks": [check, {**check, "passed": False}],
        }
    )
    assert metric(payload, "tasks_done").value == 2 == len(payload.tasks)
    assert metric(payload, "support_cost").value == Decimal("10.00")
    assert metric(payload, "checks_passed").value == 100 and len(payload.checks) == 1
    assert payload.duplicates_ignored == 3


def test_zero_denominators_show_no_share():
    payload = build(
        {
            "incident_monitoring": WATCH,
            "run_monitoring": WATCH,
            "checks": [],
            "human_review": {"source": "Дневник", "reviewed": 0, "rejected": 0},
        }
    )
    for key in ("time_to_resolve", "checks_passed", "ai_success_rate", "human_reviews", "human_rejections"):
        found = metric(payload, key)
        assert (found.state, found.value, found.denominator) == ("no_denominator", None, 0), key
    assert metric(payload, "ai_runs").value == 0 and metric(payload, "ai_failures").value == 0
    assert metric(payload, "cost_per_success").state == "no_denominator"
    only_failed = build({"run_monitoring": WATCH}, runs=vr.RunFacts(total=3, cost={"EUR": Decimal(1)}))
    found = metric(only_failed, "cost_per_success")
    assert (found.state, found.value, found.numerator, found.currency) == ("no_denominator", None, 1, "EUR")
    assert metric(only_failed, "ai_success_rate").value == 0


@pytest.mark.parametrize(
    "cost, unpriced, totals, each",
    [
        ({"EUR": "2", "USD": "3"}, 0, [("EUR", 2, "measured"), ("USD", 3, "measured")], "mixed_currencies"),
        ({"EUR": "2"}, 1, [("EUR", 2, "partial")], "missing_rates"),
        ({}, 10, [(None, None, "not_measured")], "missing_rates"),
    ],
)
def test_money_is_neither_converted_nor_guessed(cost, unpriced, totals, each):
    runs = vr.RunFacts(total=10, succeeded=8, cost={k: Decimal(v) for k, v in cost.items()}, unpriced=unpriced)
    payload = build({"run_monitoring": WATCH}, runs=runs)
    assert [(m.currency, m.value, m.state) for m in payload.metrics if m.key == "ai_cost_total"] == totals
    found = metric(payload, "cost_per_success")
    assert (found.state, found.value, found.reason) == ("not_measured", None, each)


def test_support_costs_are_summed_per_currency():
    lines = [
        {"ref": "1", "title": "Домейн", "amount": "0.10", "currency": "EUR"},
        {"ref": "2", "title": "Хостинг", "amount": "0.20", "currency": "EUR"},
        {"ref": "3", "title": "Услуга", "amount": "5", "currency": "USD"},
    ]
    payload = build({"support_costs": lines})
    found = [(m.currency, m.value) for m in payload.metrics if m.key == "support_cost"]
    assert found == [("EUR", Decimal("0.30")), ("USD", Decimal(5))]


@pytest.mark.parametrize(
    "kept_from, total, state, covered_from",
    [
        (at(1, 0), 5, "measured", date(2026, 11, 1)),
        (at(11), 5, "partial", date(2026, 11, 11)),
        (at(2, month=12), 0, "not_measured", None),  # everything may have been deleted: zero would be a guess
    ],
)
def test_deleted_run_records_are_not_counted_as_zero(kept_from, total, state, covered_from):
    runs = vr.RunFacts(total=total, succeeded=total)
    found = metric(build({"run_monitoring": WATCH}, runs=runs, runs_kept_from=kept_from), "ai_runs")
    assert (found.state, found.covered_from) == (state, covered_from)
    assert found.reason == (None if state == "measured" else "retention")
    assert found.value == (total or None)


RUN_METRICS = {key for key in vr.METRICS if key.startswith(("ai_", "human_"))} | {"cost_per_success"}


def run_metrics(payload: vr.Payload | dict) -> list[dict]:
    data = payload if isinstance(payload, dict) else payload.model_dump(mode="json")
    return [m for m in data["metrics"] if m["key"] in RUN_METRICS]


@pytest.mark.parametrize(
    "monitoring, runs, kept_from",
    [
        (WATCH, {"total": 200, "succeeded": 190, "cost": {"EUR": "3.8000"}, "newest": at(30, 18)}, None),
        (WATCH, {"total": 10, "succeeded": 8, "cost": {"EUR": "2", "USD": "3"}, "newest": at(9)}, None),
        (WATCH, {"total": 10, "succeeded": 8, "cost": {"EUR": "2"}, "unpriced": 4, "newest": at(9)}, None),
        (None, {"total": 10, "succeeded": 0, "unpriced": 10, "newest": at(9)}, None),
        ({**WATCH, "from_day": 5}, {"total": 3, "succeeded": 3, "unpriced": 3, "newest": at(9)}, at(3)),
        (WATCH, {"total": 3, "succeeded": 3, "cost": {"EUR": "1"}, "unpriced": 1, "newest": at(20)}, at(11)),
        (WATCH, {"total": 3, "succeeded": 3, "unpriced": 3, "newest": at(20)}, at(1, 9)),
        (WATCH, {}, None),
        (None, {}, None),
    ],
)
def test_an_approved_report_gives_back_the_run_facts_it_was_made_from(monitoring, runs, kept_from):
    runs = {**runs, "cost": {k: Decimal(v) for k, v in runs.get("cost", {}).items()}}
    inputs = {"run_monitoring": monitoring, "human_review": {"source": "Дневник", "reviewed": 2, "rejected": 1}}
    first = build(inputs, runs=vr.RunFacts(**runs), runs_kept_from=kept_from)
    # Through the stored form, as a correction reads it.
    facts, kept = vr.reported_runs(vr.Payload.model_validate(first.model_dump(mode="json")))
    assert run_metrics(build(inputs, runs=facts, runs_kept_from=kept)) == run_metrics(first)


def test_a_report_without_run_numbers_has_none_to_give_back():
    assert vr.reported_runs(build(runs=None)) is None  # the module was off
    assert vr.reported_runs(build({"run_monitoring": WATCH}, runs_kept_from=at(2, month=12))) is None  # all deleted


def test_more_reviews_than_the_runs_that_are_left_give_no_share():
    looked = {"human_review": {"source": "Дневник", "reviewed": 4, "rejected": 1}, "run_monitoring": WATCH}
    inputs, runs = vr.ReportInputs.model_validate(looked), vr.RunFacts(total=2, succeeded=2)
    whole, cut = vr.Facts(runs=runs), vr.Facts(runs=runs, runs_kept_from=at(4))
    assert vr.too_many_reviews(NOVEMBER, inputs, whole) and not vr.too_many_reviews(NOVEMBER, inputs, cut)
    payload = build(looked, runs=runs, runs_kept_from=at(4))
    reviews, rejections = metric(payload, "human_reviews"), metric(payload, "human_rejections")
    assert (reviews.state, reviews.value, reviews.reason) == ("not_measured", None, "retention")
    assert rejections.value == 25


@pytest.mark.parametrize(
    "inputs, wrong",
    [
        ({"tasks": [{"ref": "T-9", "title": "Обновяване", "done_on": "2026-12-01"}]}, "T-9"),
        ({"checks": [{"ref": "C-9", "title": "Архив", "passed": True, "checked_on": "2026-10-31"}]}, "C-9"),
        ({"incident_monitoring": {"source": "Монитор", "to_day": 31}}, "Монитор"),
        (
            {
                "availability": {
                    "source": "Монитор",
                    "observed_minutes": 43_201,
                    "down_minutes": 0,
                    "checked_at": "2026-11-30T10:00:00Z",
                }
            },
            "Монитор",
        ),
        ({"incident_monitoring": WATCH}, None),
    ],
)
def test_inputs_of_another_month_are_named(inputs, wrong):
    assert vr.outside(vr.ReportInputs.model_validate(inputs), NOVEMBER) == wrong


@pytest.mark.parametrize(
    "inputs",
    [
        {"incident_monitoring": {"source": "Монитор", "from_day": 20, "to_day": 10}},
        {
            "availability": {
                "source": "Монитор",
                "observed_minutes": 5,
                "down_minutes": 6,
                "checked_at": "2026-11-30T10:00Z",
            }
        },
        {"human_review": {"source": "Дневник", "reviewed": 1, "rejected": 2}},
        {"support_costs": [{"ref": "1", "title": "Хостинг", "amount": "-1", "currency": "EUR"}]},
        {"support_costs": [{"ref": "1", "title": "Хостинг", "amount": "1", "currency": "лв"}]},
        {"next_actions": ["<b>Виж</b> това"]},
        {"limitations": ["password: Qwerty12345!"]},
        {"uptime": "100%"},
    ],
)
def test_impossible_inputs_are_refused(inputs):
    with pytest.raises(ValidationError):
        vr.ReportInputs.model_validate(inputs)


def test_the_fingerprint_follows_the_facts_only():
    first, again = example("bg"), example("bg")
    assert vr.fingerprint(first) == vr.fingerprint(again)
    assert vr.fingerprint(first) != vr.fingerprint(example("en"))


def test_the_fingerprint_does_not_move_with_the_retention():
    def on(day: int, total: int = 5) -> str:
        # Without rates the cost metrics name that reason and not the retention, and are cut all the same.
        runs = vr.RunFacts(total=total, succeeded=5, cost={"EUR": Decimal(1)}, unpriced=1)
        payload = build({"run_monitoring": WATCH}, runs=runs, runs_kept_from=at(day))
        assert metric(payload, "ai_runs").covered_from == date(2026, 11, day)
        return vr.fingerprint(payload)

    assert on(11) == on(12) != on(12, total=6)


# --------------------------------------------------------------------------- preparing and approving


class Clock:
    now = AFTER

    def __call__(self):
        return self.now


@pytest.fixture
def clock(monkeypatch):
    held = Clock()
    monkeypatch.setattr("app.ops.reports.utcnow", held)
    return held


@pytest.fixture
def reports_on(monkeypatch, clock):
    settings = get_settings()
    modules = {m.strip() for m in settings.ops_modules.split(",") if m.strip()}
    monkeypatch.setattr(settings, "ops_modules", ",".join(sorted({*modules, "reports"})))
    monkeypatch.setattr(settings, "client_portal_enabled", True)


@pytest.fixture
def org(db, tenants, reports_on):
    return tenants["tenant-a"]["org"]


def seed_run(db, tenant, started: datetime, recorded: datetime | None = None, **values) -> None:
    values = {"status": "succeeded", "provider": "example", "model": "small", "source": "manual_import", **values}
    db.add(
        OpsRun(
            organization_id=tenant["org"],
            agent_id=tenant["agent"],
            external_id=uuid.uuid4().hex,
            started_at=started,
            duration_ms=10,
            input_tokens=1_000_000,
            created_at=recorded or started,
            **values,
        )
    )
    db.commit()


def seed_incident(db, tenant, number: int, detected: datetime, resolved: datetime | None = None, **values) -> None:
    db.add(
        OpsIncident(
            organization_id=tenant["org"],
            number=number,
            title=values.pop("title", "Бавни отговори"),
            severity="sev3",
            impact="internal",
            status="resolved" if resolved else "detected",
            detected_at=detected,
            resolved_at=resolved,
            updated_at=values.pop("updated", resolved or detected),
            **values,
        )
    )
    db.commit()


def prepare(client, org, period="2026-11", **inputs):
    return client.post(f"{base(org)}/reports", json={"period": period, "inputs": inputs})


def step(client, org, report: dict, what: str, **body):
    body = body or {"expected_version": report["lock_version"]}
    return client.post(f"{base(org)}/reports/{report['id']}/{what}", json=body)


def approved(client, org, period="2026-11", **inputs) -> dict:
    report = prepare(client, org, period, **inputs).json()
    response = step(client, org, report, "approve")
    assert response.status_code == 200, response.text
    return response.json()


def numbers(report: dict) -> dict:
    return {m["key"]: m["value"] for m in report["payload"]["metrics"]}


def actions(db) -> list[str]:
    return list(db.scalars(select(AuditLog.action).where(AuditLog.action.like("ops.report%")).order_by(AuditLog.id)))


def test_the_module_is_off_until_it_is_named(db, tenants, monkeypatch, clock):
    assert "reports" not in Settings.model_fields["ops_modules"].default.split(",")
    monkeypatch.setattr(get_settings(), "client_portal_enabled", True)
    org, staff = tenants["tenant-a"]["org"], login("owner.a@example.com")
    activate(db, staff, org)
    client = signed_in(db)
    assert client.get("/api/portal/dashboard").json()["reports"] is False
    for response in (
        staff.get(f"{base(org)}/reports"),
        prepare(staff, org),
        client.get("/api/portal/reports"),
        client.get("/api/portal/reports/2026-11/versions/1"),
    ):
        assert response.status_code == 404
    assert db.scalar(select(func.count()).select_from(OpsValueReport)) == 0


def test_the_records_make_the_numbers(db, tenants, org):
    tenant, staff = tenants["tenant-a"], login("owner.a@example.com")
    db.add(
        OpsRateCard(
            organization_id=org,
            provider="example",
            model="small",
            version="1",
            currency="EUR",
            input_per_million=Decimal("0.5"),
            output_per_million=Decimal(0),
            effective_from=at(1, month=10),
            source_note="Примерна цена",
        )
    )
    for day in (2, 3, 4):
        seed_run(db, tenant, at(day))
    seed_run(db, tenant, at(5), status="failed", error_category="provider_error")
    seed_run(db, tenant, at(1, month=12))  # the next month
    seed_run(db, tenants["tenant-b"], at(5))  # another organisation
    seed_incident(db, tenant, 1, at(4, 10), at(4, 11, 30))
    seed_incident(db, tenants["tenant-b"], 1, at(4, 10), title="Чужд инцидент")
    response = prepare(staff, org, run_monitoring=WATCH, incident_monitoring=WATCH, tasks=[])
    assert response.status_code == 201 and response.headers["cache-control"] == "no-store"
    report = response.json()
    found = numbers(report)
    assert (found["ai_runs"], found["ai_success_rate"], found["ai_cost_total"]) == ("4", "75.00", "2.0000")
    assert found["cost_per_success"] == "0.6667"  # 2.00 / 3
    assert (found["incidents"], found["time_to_resolve"], found["tasks_done"]) == ("1", "90", "0")
    assert "Чужд" not in response.text
    assert (report["status"], report["version"], report["prepared_by"]) == ("draft", 1, "owner.a")
    assert report["late_records"] == 0


def test_preparing_twice_and_regenerating_change_nothing(db, tenants, org):
    staff = login("owner.a@example.com")
    first = prepare(staff, org, incident_monitoring=WATCH).json()
    again = prepare(staff, org)
    assert again.status_code == 200 and again.json()["id"] == first["id"]
    assert again.json()["inputs"] == first["inputs"]  # the second request did not empty the draft
    same = step(staff, org, first, "regenerate").json()
    assert (same["lock_version"], same["payload"]) == (first["lock_version"], first["payload"])
    assert actions(db) == ["ops.report_prepared"]


def test_two_people_preparing_at_once_get_one_draft(db, tenants, org):
    clients = [login("owner.a@example.com") for _ in range(4)]
    with ThreadPoolExecutor(max_workers=4) as pool:
        responses = list(pool.map(lambda client: prepare(client, org), clients))
    assert sorted(r.status_code for r in responses) == [200, 200, 200, 201]
    assert len({r.json()["id"] for r in responses}) == 1
    assert db.scalar(select(func.count()).select_from(OpsValueReport)) == 1


def test_an_old_page_cannot_overwrite_a_newer_draft(tenants, org):
    staff = login("owner.a@example.com")
    report = prepare(staff, org).json()
    url = f"{base(org)}/reports/{report['id']}"
    body = {"expected_version": report["lock_version"], "inputs": {"limitations": ["Два дни без наблюдение"]}}
    saved = staff.put(url, json=body)
    assert saved.status_code == 200 and saved.json()["payload"]["limitations"] == ["Два дни без наблюдение"]
    assert staff.put(url, json={**body, "inputs": {}}).json()["code"] == "ops_stale"
    assert step(staff, org, report, "approve").json()["code"] == "ops_stale"
    assert staff.get(url).json()["inputs"]["limitations"] == ["Два дни без наблюдение"]


def test_late_data_stops_the_approval_until_the_report_is_prepared_again(db, tenants, org, clock):
    tenant, staff = tenants["tenant-a"], login("owner.a@example.com")
    seed_run(db, tenant, at(5))
    report = prepare(staff, org, run_monitoring=WATCH).json()
    assert numbers(report)["ai_runs"] == "1"
    clock.now = AFTER + timedelta(hours=2)
    seed_run(db, tenant, at(29), recorded=AFTER + timedelta(hours=1))
    assert staff.get(f"{base(org)}/reports").json()[0]["late_records"] == 1
    refused = step(staff, org, report, "approve")
    assert (refused.status_code, refused.json()["code"]) == (409, "ops_report_outdated")
    fresh = step(staff, org, report, "regenerate").json()
    assert (numbers(fresh)["ai_runs"], fresh["late_records"]) == ("2", 0)
    done = step(staff, org, fresh, "approve").json()
    assert (done["status"], done["approved_by"]) == ("approved", "owner.a")
    assert step(staff, org, done, "approve").json()["lock_version"] == done["lock_version"]  # pressed twice
    assert actions(db) == ["ops.report_prepared", "ops.report_updated", "ops.report_approved"]


def test_a_month_is_approved_only_after_it_ends(tenants, org, clock):
    staff = login("owner.a@example.com")
    assert prepare(staff, org, "2027-01").json()["code"] == "ops_report_future"
    december = prepare(staff, org, "2026-12", incident_monitoring={"source": "Монитор", "to_day": 31}).json()
    assert december["complete"] is False
    assert step(staff, org, december, "approve").json()["code"] == "ops_report_month_open"
    clock.now = datetime(2027, 1, 2, 8, tzinfo=UTC)
    # The draft still holds the numbers of a half month.
    assert step(staff, org, december, "approve").json()["code"] == "ops_report_outdated"
    whole = step(staff, org, december, "regenerate").json()
    assert whole["complete"] is True and step(staff, org, whole, "approve").status_code == 200


def test_what_does_not_belong_to_the_month_is_refused(db, tenants, org):
    staff = login("owner.a@example.com")
    task = {"ref": "T-9", "title": "Обновяване", "done_on": "2026-12-01"}
    refused = prepare(staff, org, tasks=[task])
    assert (refused.status_code, refused.json()["code"]) == (422, "ops_report_outside")
    seed_run(db, tenants["tenant-a"], at(5))
    looked = {"source": "Дневник", "reviewed": 2, "rejected": 0}
    assert prepare(staff, org, human_review=looked).json()["code"] == "ops_report_reviews"
    assert prepare(staff, org, "2026-13").status_code == 422
    assert db.scalar(select(func.count()).select_from(OpsValueReport)) == 0


def test_a_correction_is_a_new_version_and_the_old_one_stays_readable(db, tenants, org, clock):
    tenant, staff = tenants["tenant-a"], login("owner.a@example.com")
    activate(db, staff, org)
    first = approved(staff, org, incident_monitoring=WATCH)
    assert prepare(staff, org).json()["code"] == "ops_report_approved"
    url = f"{base(org)}/reports/{first['id']}"
    assert staff.put(url, json={"expected_version": first["lock_version"], "inputs": {}}).json()["code"] == (
        "ops_report_locked"
    )
    clock.now = AFTER + timedelta(days=1)
    seed_incident(db, tenant, 1, at(8, 10), at(8, 11), updated=clock.now - timedelta(hours=1))
    assert step(staff, org, first, "correction", reason="кратко").status_code == 201
    draft = staff.get(f"{base(org)}/reports").json()[0]
    assert (draft["version"], draft["status"]) == (2, "draft")
    assert step(staff, org, first, "correction", reason="Втори опит").json()["id"] == draft["id"]

    client = signed_in(db)
    listed = client.get("/api/portal/reports").json()
    assert [(r["version"], r["status"]) for r in listed] == [(1, "approved")]  # the draft is not there
    assert client.get("/api/portal/reports/2026-11/versions/2").status_code == 404

    assert step(staff, org, draft, "approve").status_code == 200
    listed = client.get("/api/portal/reports").json()
    assert [(r["version"], r["status"], r["correction_reason"]) for r in listed] == [
        (2, "approved", "кратко"),
        (1, "superseded", None),
    ]
    old = client.get("/api/portal/reports/2026-11/versions/1").json()
    new = client.get("/api/portal/reports/2026-11/versions/2").json()
    assert (numbers(old)["incidents"], numbers(new)["incidents"]) == ("0", "1")
    assert old["payload"] == first["payload"] and old["superseded_at"]
    assert step(staff, org, first, "correction", reason="Стара версия").json()["code"] == "ops_report_locked"


def rate(db, org) -> None:
    db.add(
        OpsRateCard(
            organization_id=org,
            provider="example",
            model="small",
            version="1",
            currency="EUR",
            input_per_million=Decimal("0.5"),
            output_per_million=Decimal(0),
            effective_from=at(1, month=10),
            source_note="Примерна цена",
        )
    )


def test_a_correction_after_the_retention_keeps_the_approved_run_numbers(db, tenants, org, clock):
    tenant, staff = tenants["tenant-a"], login("owner.a@example.com")
    rate(db, org)
    for day in (2, 3, 4):
        seed_run(db, tenant, at(day))
    seed_run(db, tenant, at(5), status="failed", error_category="provider_error")
    looked = {"source": "Дневник", "reviewed": 4, "rejected": 1}
    first = approved(staff, org, run_monitoring=WATCH, human_review=looked)
    assert (numbers(first)["ai_runs"], numbers(first)["ai_cost_total"]) == ("4", "2.0000")

    # Every run of the month is deleted, then the approved version is corrected and approved on another day.
    for version, now in ((2, at(1, month=3, year=2027)), (3, at(1, month=5, year=2027))):
        clock.now = now
        observability.purge_expired(db, now)
        started = step(staff, org, first, "correction", reason="Грешка в задачите")
        assert started.status_code == 201, started.text
        draft = started.json()
        assert draft["version"] == version and run_metrics(draft["payload"]) == run_metrics(first["payload"])
        clock.now = now + timedelta(days=1)
        done = step(staff, org, draft, "approve")
        assert done.status_code == 200, done.text
        first = done.json()
    # The reviews are still compared with all the approved runs.
    draft = step(staff, org, first, "correction", reason="Още една грешка").json()
    more = {"run_monitoring": WATCH, "human_review": {**looked, "reviewed": 5}}
    body = {"expected_version": draft["lock_version"], "inputs": more}
    refused = staff.put(f"{base(org)}/reports/{draft['id']}", json=body)
    assert (refused.status_code, refused.json()["code"]) == (422, "ops_report_reviews")


def test_a_correction_adds_the_late_runs_to_the_approved_ones(db, tenants, org, clock):
    tenant, staff = tenants["tenant-a"], login("owner.a@example.com")
    for day in (2, 3, 20):
        seed_run(db, tenant, at(day))
    first = approved(staff, org, run_monitoring=WATCH)
    clock.now = at(2, month=2, year=2027)  # 90 days back is 4 November
    observability.purge_expired(db, clock.now)
    assert db.scalar(select(func.count()).select_from(OpsRun)) == 1
    seed_run(db, tenant, at(29), recorded=AFTER + timedelta(days=5), status="failed", error_category="provider_error")
    seed_run(db, tenant, at(2), recorded=AFTER + timedelta(days=6))  # a deleted run, imported again
    draft = step(staff, org, first, "correction", reason="Късно записано изпълнение").json()
    found = {m["key"]: m for m in draft["payload"]["metrics"]}
    assert (found["ai_runs"]["value"], found["ai_failures"]["value"], found["ai_runs"]["state"]) == (
        "4",
        "1",
        "measured",
    )


def test_a_month_cut_by_the_retention_can_be_prepared_and_approved_the_next_day(db, tenants, org, clock):
    tenant, staff = tenants["tenant-a"], login("owner.a@example.com")
    for day in (2, 3, 20, 21):
        seed_run(db, tenant, at(day))
    clock.now = at(2, month=2, year=2027)
    observability.purge_expired(db, clock.now)
    looked = {"source": "Дневник", "reviewed": 4, "rejected": 1}
    prepared = prepare(staff, org, run_monitoring=WATCH, human_review=looked)
    assert prepared.status_code == 201, prepared.text
    found = {m["key"]: m for m in prepared.json()["payload"]["metrics"]}
    assert (found["ai_runs"]["value"], found["ai_runs"]["reason"]) == ("2", "retention")
    assert (found["human_reviews"]["state"], found["human_reviews"]["value"]) == ("not_measured", None)
    clock.now += timedelta(days=1)
    assert observability.purge_expired(db, clock.now)["runs"] == 0  # no record changed
    done = step(staff, org, prepared.json(), "approve")
    assert done.status_code == 200, done.text


@pytest.mark.parametrize(
    "statement",
    [
        "UPDATE ops_value_reports SET payload = '{}'",
        "UPDATE ops_value_reports SET inputs = '{\"tasks\": []}'",
        "UPDATE ops_value_reports SET period = '2026-10'",
        "UPDATE ops_value_reports SET approved_at = now()",
        "UPDATE ops_value_reports SET status = 'draft', approved_at = NULL",
    ],
)
def test_the_database_keeps_an_approved_report_as_it_is(db, tenants, org, statement):
    approved(login("owner.a@example.com"), org)
    with pytest.raises(DBAPIError, match="an approved report does not change"):
        db.execute(text(statement))


@pytest.mark.parametrize(
    "statement, constraint",
    [
        ("UPDATE ops_value_reports SET status = 'approved'", "approval"),
        ("UPDATE ops_value_reports SET superseded_at = now()", "superseded"),
        ("UPDATE ops_value_reports SET version = 0, correction_reason = 'x'", "version"),
        ("UPDATE ops_value_reports SET version = 2", "correction"),
        ("UPDATE ops_value_reports SET period = '2026-13'", "period"),
    ],
)
def test_the_database_refuses_an_impossible_draft(db, tenants, org, statement, constraint):
    prepare(login("owner.a@example.com"), org)
    with pytest.raises(DBAPIError, match=f"ck_ops_value_reports_{constraint}"):
        db.execute(text(statement))


# --------------------------------------------------------------------------- who may do what


@pytest.mark.parametrize(
    "role, may_prepare, may_approve",
    [
        (OpsRole.VIEWER, False, False),
        (OpsRole.OPERATOR, True, False),
        (OpsRole.REVIEWER, False, True),
        (OpsRole.ADMIN, True, True),
    ],
)
def test_operators_prepare_and_reviewers_approve(db, tenants, org, role, may_prepare, may_approve):
    report = prepare(login("owner.a@example.com"), org).json()
    add_member(db, db.get(OpsOrganization, org), "member@example.com", role)
    member = login("member@example.com")
    assert member.get(f"{base(org)}/reports").status_code == 200
    assert prepare(member, org, "2026-10").status_code == (201 if may_prepare else 403)
    assert step(member, org, report, "regenerate").status_code == (200 if may_prepare else 403)
    assert step(member, org, report, "approve").status_code == (200 if may_approve else 403)


def test_another_organisation_sees_nothing(db, tenants, org):
    owner_a, owner_b = login("owner.a@example.com"), login("owner.b@example.com")
    report, other = approved(owner_a, org), tenants["tenant-b"]["org"]
    assert owner_b.get(f"{base(org)}/reports").status_code == 404
    assert owner_b.get(f"{base(other)}/reports").json() == []
    assert owner_b.get(f"{base(other)}/reports/{report['id']}").status_code == 404
    assert step(owner_b, other, report, "correction", reason="Чужд отчет").status_code == 404
    activate(db, owner_b, other, "client.b@example.com")
    client = signed_in(db, "client.b@example.com")
    assert client.get("/api/portal/reports").json() == []
    foreign = client.get("/api/portal/reports/2026-11/versions/1")
    missing = client.get("/api/portal/reports/2026-10/versions/1")
    assert foreign.status_code == missing.status_code == 404
    assert {**foreign.json(), "request_id": None} == {**missing.json(), "request_id": None}


def test_the_client_reads_approved_reports_without_staff_details(db, tenants, org):
    staff = login("owner.a@example.com")
    activate(db, staff, org)
    client = signed_in(db)
    assert client.get("/api/portal/dashboard").json()["reports"] is True
    draft = prepare(staff, org, incident_monitoring=WATCH, limitations=["Без данни за един ден"]).json()
    assert client.get("/api/portal/reports").json() == []
    assert client.get("/api/portal/reports/2026-11/versions/1").status_code == 404
    step(staff, org, draft, "approve")
    response = client.get("/api/portal/reports/2026-11/versions/1")
    assert response.status_code == 200 and response.headers["cache-control"] == "no-store"
    assert set(response.json()) == {
        "period",
        "version",
        "status",
        "synthetic",
        "approved_at",
        "superseded_at",
        "correction_reason",
        "payload",
    }
    assert "owner.a" not in response.text
    assert response.json()["payload"]["limitations"] == ["Без данни за един ден"]
    # The portal stays read-only and shuts when the person signs out or loses access.
    for method in ("post", "put", "patch", "delete"):
        assert getattr(client, method)("/api/portal/reports/2026-11/versions/1").status_code == 405
    second = signed_in(db)
    assert second.post("/api/portal/logout").status_code == 204
    assert second.get("/api/portal/reports").status_code == 401
    user = db.scalar(select(PortalUser))
    assert staff.post(f"{base(org)}/portal-users/{user.id}/disable").status_code == 200
    for path in ("/api/portal/reports", "/api/portal/reports/2026-11/versions/1"):
        assert client.get(path).status_code == 401


def test_sample_data_marks_the_report(db, tenants, org):
    staff = login("owner.a@example.com")
    seed_run(db, tenants["tenant-a"], at(5), source="synthetic")
    assert prepare(staff, org, run_monitoring=WATCH).json()["synthetic"] is True
    assert prepare(staff, org, "2026-10").json()["synthetic"] is False
