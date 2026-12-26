"""What needs attention today, and how long a client waited for the first real reply (docs/ADMIN_CRM.md).

An open enquiry is shown once, in the group that matters most, with every reason it is there. The rules read only what
is recorded: the enquiry's state and owner, follow-ups, the next action, quotations and the work events people wrote
down. They never look at who the client is: not the name, the language, the address, the country or the e-mail.

A reply counts only when a person recorded one. The confirmation the site shows after sending, a change of state and a
published quotation are not replies; an enquiry that moved on without a recorded reply is reported as "not recorded",
never as answered or as late. Nothing here sends anything.

`today_counts` and `first_reply_times` are plain functions over a database session for other screens to read.
"""

from __future__ import annotations

import uuid
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, field
from datetime import date, datetime, timedelta
from statistics import median

from sqlalchemy import ColumnElement, select
from sqlalchemy.orm import Session

from app.crm.models import LeadTask, LeadWorkEvent
from app.crm.schedule import Schedule, current
from app.models import Lead, LeadStatus, utcnow
from app.opportunities.models import LeadOpportunity
from app.quotations.models import Quotation
from app.quotations.service import detailed_status

# In this order: an enquiry goes into the first group whose condition holds.
GROUPS = (
    "unassigned_new",
    "overdue",
    "quotation_expiring",
    "waiting_team",
    "missing_next_step",
    "waiting_client",
)
OPEN_STATUSES = (
    LeadStatus.NEW.value,
    LeadStatus.CONTACTED.value,
    LeadStatus.QUALIFIED.value,
    LeadStatus.PROPOSAL.value,
)
# Demonstration records of a development database are not part of any measurement.
SYNTHETIC_SOURCE = "synthetic_seed"


@dataclass(frozen=True)
class Reason:
    """Why an enquiry is in its group. `code` is translated by the page; the rest is what the sentence needs."""

    code: str
    on: date | None = None
    at: datetime | None = None
    detail: str | None = None


@dataclass(frozen=True)
class QuotationFact:
    status: str
    published_at: datetime
    valid_until: date | None = None
    decided_at: datetime | None = None
    withdrawn_at: datetime | None = None


@dataclass(frozen=True)
class TaskFact:
    title: str
    due_on: date | None = None


@dataclass(frozen=True)
class Facts:
    """Everything the rules may look at. Nothing that identifies the client belongs here."""

    status: str
    has_owner: bool
    received_at: datetime
    tasks: Sequence[TaskFact] = ()
    next_action: str | None = None
    next_action_due: date | None = None
    quotations: Sequence[QuotationFact] = ()
    events: Sequence[LeadWorkEvent] = ()


@dataclass(frozen=True)
class Placement:
    group: str
    reasons: tuple[Reason, ...]
    # Who is expected to act: "client", "team", or None when the record does not say.
    waiting_on: str | None
    since: datetime
    # The manual correction in force, if any.
    correction: LeadWorkEvent | None = None


@dataclass(frozen=True)
class FirstReply:
    # "replied", "waiting" (still new, nobody recorded a reply) or "not_recorded" (moved on without one).
    state: str
    at: datetime | None = None
    channel: str | None = None
    elapsed_minutes: int | None = None
    working_minutes: int | None = None


@dataclass(frozen=True)
class FirstReplyTimes:
    enquiries: int
    # One value per answered enquiry, from receiving it to the first reply a person recorded, the shortest first.
    working_minutes: tuple[int, ...]
    elapsed_minutes: tuple[int, ...]
    # No reply was recorded: `waiting` are still new, `not_recorded` moved on without one.
    waiting: int
    not_recorded: int

    @property
    def without_reply(self) -> int:
        return self.waiting + self.not_recorded


@dataclass(frozen=True)
class FirstReplyStats:
    period_days: int
    enquiries: int
    replied: int
    waiting: int
    not_recorded: int
    # Middle values of the answered enquiries; None while there is none.
    median_elapsed_minutes: int | None
    median_working_minutes: int | None


# --------------------------------------------------------------------------- rules


def effective(events: Iterable[LeadWorkEvent]) -> list[LeadWorkEvent]:
    """The entries that count, in the order they were written: without the undone ones and the undo entries."""
    ordered = sorted(events, key=lambda event: event.number)
    undone = {event.undoes for event in ordered if event.kind == "undo"}
    return [event for event in ordered if event.kind != "undo" and event.number not in undone]


def first_reply(status: str, received_at: datetime, events: Iterable[LeadWorkEvent], schedule: Schedule) -> FirstReply:
    replies = [event for event in effective(events) if event.kind == "reply" and event.occurred_at is not None]
    if not replies:
        return FirstReply(state="waiting" if status == LeadStatus.NEW.value else "not_recorded")
    first = min(replies, key=lambda event: (event.occurred_at, event.number))
    return FirstReply(
        state="replied",
        at=first.occurred_at,
        channel=first.channel,
        elapsed_minutes=max(0, int((first.occurred_at - received_at).total_seconds() // 60)),
        working_minutes=schedule.working_minutes(received_at, first.occurred_at),
    )


def _last_move(facts: Facts, events: list[LeadWorkEvent]) -> tuple[datetime, str | None, Reason]:
    """The latest thing that happened between the client and the team, and who acts after it."""
    exchanges = [event for event in events if event.kind in ("reply", "client_reply")]
    new = facts.status == LeadStatus.NEW.value
    moves: list[tuple[datetime, int, str | None, Reason]] = [
        # An enquiry that moved on without a recorded reply: whose turn it is, is not known.
        (facts.received_at, 0, "team", Reason("no_reply", at=facts.received_at))
        if new
        else (facts.received_at, 0, None, Reason("reply_not_recorded", at=facts.received_at))
    ]
    for event in exchanges:
        if event.kind == "reply":
            moves.append((event.occurred_at, event.number, "client", Reason("we_replied", at=event.occurred_at)))
        else:
            moves.append((event.occurred_at, event.number, "team", Reason("client_wrote", at=event.occurred_at)))
    for quotation in facts.quotations:
        if quotation.status in ("published", "expired"):
            at = quotation.published_at
            moves.append((at, 0, "client", Reason("quotation_sent", at=at, on=quotation.valid_until)))
        elif quotation.status in ("accepted", "declined") and quotation.decided_at:
            moves.append(
                (quotation.decided_at, 0, "team", Reason(f"quotation_{quotation.status}", at=quotation.decided_at))
            )
        elif quotation.status == "withdrawn" and quotation.withdrawn_at:
            moves.append((quotation.withdrawn_at, 0, "team", Reason("quotation_withdrawn", at=quotation.withdrawn_at)))
    at, _number, side, reason = max(moves, key=lambda move: (move[0], move[1]))
    return at, side, reason


def _correction(facts: Facts, events: list[LeadWorkEvent]) -> LeadWorkEvent | None:
    """The last correction, unless something newer was recorded after it."""
    corrections = [event for event in events if event.kind == "correction"]
    if not corrections:
        return None
    last = corrections[-1]
    if any(event.kind in ("reply", "client_reply") and event.number > last.number for event in events):
        return None
    moments = [
        moment
        for quotation in facts.quotations
        for moment in (quotation.published_at, quotation.decided_at, quotation.withdrawn_at)
        if moment is not None and quotation.status != "superseded"
    ]
    return None if any(moment > last.created_at for moment in moments) else last


def place(facts: Facts, day: date, schedule: Schedule) -> Placement:
    """The group of an open enquiry on a calendar day, and every reason that applies to it."""
    events = effective(facts.events)
    since, side, move = _last_move(facts, events)
    correction = _correction(facts, events)
    if correction is not None:
        since, side = correction.created_at, correction.waiting_on

    overdue: list[Reason] = []
    due_today: list[Reason] = []
    upcoming: list[Reason] = []
    planned = False
    for task in sorted(facts.tasks, key=lambda task: (task.due_on is None, task.due_on or day)):
        if task.due_on is not None and task.due_on < day:
            overdue.append(Reason("task_overdue", on=task.due_on, detail=task.title))
        elif task.due_on == day:
            due_today.append(Reason("task_today", on=task.due_on, detail=task.title))
        else:
            upcoming.append(Reason("work_planned", on=task.due_on, detail=task.title))
        planned = True
    if facts.next_action or facts.next_action_due:
        planned = True
        if facts.next_action_due is not None and facts.next_action_due < day:
            overdue.append(Reason("next_action_overdue", on=facts.next_action_due, detail=facts.next_action))
        elif facts.next_action_due == day:
            due_today.append(Reason("next_action_today", on=day, detail=facts.next_action))
        else:
            upcoming.append(Reason("work_planned", on=facts.next_action_due, detail=facts.next_action))
    if correction is not None and correction.until is not None:
        planned = True
        if correction.until < day:
            overdue.append(Reason("correction_passed", on=correction.until, detail=correction.body))
        elif correction.until == day:
            due_today.append(Reason("correction_passed", on=day, detail=correction.body))

    expiring: list[Reason] = []
    limit = day + timedelta(days=schedule.quotation_expiring_days)
    newest = max((quotation.published_at for quotation in facts.quotations), default=None)
    for quotation in facts.quotations:
        if quotation.valid_until is None:
            continue
        if quotation.status == "expired":
            if quotation.published_at < newest:
                continue  # a later quotation took its place, whatever became of that one
            expiring.append(Reason("quotation_expired", on=quotation.valid_until))
        elif quotation.status == "published":
            # A date brings the enquiry back by itself; a quotation without one is not a next step.
            planned = True
            if quotation.valid_until <= limit:
                expiring.append(Reason("quotation_expiring", on=quotation.valid_until))

    turn = (
        Reason("set_by_hand", at=correction.created_at, on=correction.until, detail=correction.body)
        if correction is not None
        else move
    )
    reasons: list[Reason] = []
    if facts.status == LeadStatus.NEW.value and not facts.has_owner:
        group = "unassigned_new"
        reasons.append(Reason("new_without_owner", at=facts.received_at))
    elif overdue:
        group = "overdue"
    elif expiring:
        group = "quotation_expiring"
    elif side == "team" or due_today or (side is None and planned):
        group = "waiting_team"
    elif not planned:
        group = "missing_next_step"
    else:
        group = "waiting_client"
    # What put it in the group comes first; the rest follows, so nothing that needs work is hidden by the grouping.
    ordered = [*overdue, *expiring, *due_today]
    if group == "missing_next_step":
        ordered = [Reason("nothing_planned"), *ordered, turn]
    elif group == "waiting_team" and side == "team":
        ordered = [turn, *ordered]
    else:
        ordered = [*ordered, turn]
    reasons += ordered
    if upcoming and not overdue and not due_today:
        reasons.append(min(upcoming, key=lambda reason: reason.on or date.max))
    if not planned and group not in ("missing_next_step", "unassigned_new"):
        reasons.append(Reason("nothing_planned"))
    if not facts.has_owner and group != "unassigned_new":
        reasons.append(Reason("no_owner"))
    return Placement(group=group, reasons=tuple(reasons), waiting_on=side, since=since, correction=correction)


# --------------------------------------------------------------------------- reading the records


@dataclass
class Row:
    lead: Lead
    placement: Placement
    reply: FirstReply
    # The number of the last work event: what an editor sends back as `expected_version`.
    version: int = 0


@dataclass
class _Records:
    tasks: dict[uuid.UUID, list[TaskFact]] = field(default_factory=dict)
    events: dict[uuid.UUID, list[LeadWorkEvent]] = field(default_factory=dict)
    quotations: dict[uuid.UUID, list[QuotationFact]] = field(default_factory=dict)
    actions: dict[uuid.UUID, tuple[str | None, date | None]] = field(default_factory=dict)


def _records(db: Session, ids: Sequence[uuid.UUID], day: date) -> _Records:
    found = _Records()
    if not ids:
        return found
    for task in db.scalars(select(LeadTask).where(LeadTask.lead_id.in_(ids), LeadTask.state == "open")).all():
        found.tasks.setdefault(task.lead_id, []).append(TaskFact(title=task.title, due_on=task.due_on))
    for event in db.scalars(select(LeadWorkEvent).where(LeadWorkEvent.lead_id.in_(ids))).all():
        found.events.setdefault(event.lead_id, []).append(event)
    for quotation in db.scalars(select(Quotation).where(Quotation.lead_id.in_(ids))).unique().all():
        found.quotations.setdefault(quotation.lead_id, []).append(
            QuotationFact(
                status=detailed_status(quotation, day),
                published_at=quotation.published_at,
                valid_until=quotation.valid_until,
                decided_at=quotation.decided_at,
                withdrawn_at=quotation.withdrawn_at,
            )
        )
    for lead_id, action, due in db.execute(
        select(LeadOpportunity.lead_id, LeadOpportunity.next_action, LeadOpportunity.next_action_due).where(
            LeadOpportunity.lead_id.in_(ids)
        )
    ).all():
        found.actions[lead_id] = (action, due)
    return found


def _facts(lead: Lead, records: _Records) -> Facts:
    action, due = records.actions.get(lead.id, (None, None))
    return Facts(
        status=lead.status,
        has_owner=lead.owner_id is not None,
        received_at=lead.created_at,
        tasks=records.tasks.get(lead.id, ()),
        next_action=action or None,
        next_action_due=due,
        quotations=records.quotations.get(lead.id, ()),
        events=records.events.get(lead.id, ()),
    )


def _row(lead: Lead, records: _Records, day: date, schedule: Schedule) -> Row:
    facts = _facts(lead, records)
    return Row(
        lead=lead,
        placement=place(facts, day, schedule),
        reply=first_reply(lead.status, lead.created_at, facts.events, schedule),
        version=max((event.number for event in facts.events), default=0),
    )


def lead_row(db: Session, lead: Lead, now: datetime | None = None) -> Row:
    """One enquiry in the same terms as the list (also for a closed one, whose group then means nothing)."""
    schedule = current()
    day = schedule.local_day(now or utcnow())
    return _row(lead, _records(db, [lead.id], day), day, schedule)


def today_rows(db: Session, *, owner: str | None = None, now: datetime | None = None) -> list[Row]:
    """Every open enquiry with its group, the most urgent first. `owner` is "none" or the id of an administrator."""
    schedule = current()
    day = schedule.local_day(now or utcnow())
    query = select(Lead).where(Lead.status.in_(OPEN_STATUSES))
    if owner == "none":
        query = query.where(Lead.owner_id.is_(None))
    elif owner:
        query = query.where(Lead.owner_id == uuid.UUID(owner))
    leads = db.scalars(query).all()
    records = _records(db, [lead.id for lead in leads], day)
    rows = [_row(lead, records, day, schedule) for lead in leads]
    # Inside a group: the earliest date first, then who has waited longest.
    rows.sort(
        key=lambda row: (
            GROUPS.index(row.placement.group),
            next((reason.on for reason in row.placement.reasons if reason.on), date.max),
            row.placement.since,
            str(row.lead.id),
        )
    )
    return rows


def count_groups(rows: Iterable[Row]) -> dict[str, int]:
    counts = dict.fromkeys(GROUPS, 0)
    for row in rows:
        counts[row.placement.group] += 1
    return counts


def today_counts(db: Session, *, owner: str | None = None, now: datetime | None = None) -> dict[str, int]:
    """How many open enquiries are in each group of the day; every group is present, also with 0."""
    return count_groups(today_rows(db, owner=owner, now=now))


def first_reply_times(db: Session, start: datetime, end: datetime, *conditions: ColumnElement[bool]) -> FirstReplyTimes:
    """How long the enquiries received from `start` (included) to `end` (not included) waited for a real reply.

    `conditions` narrow the enquiries (for example `Lead.source != "synthetic_seed"`); nothing is left out without one.
    Erased enquiries are not in it.
    """
    schedule = current()
    leads = db.execute(
        select(Lead.id, Lead.status, Lead.created_at).where(
            Lead.created_at >= start, Lead.created_at < end, *conditions
        )
    ).all()
    events: dict[uuid.UUID, list[LeadWorkEvent]] = {}
    if leads:
        for event in db.scalars(
            select(LeadWorkEvent).where(LeadWorkEvent.lead_id.in_([lead.id for lead in leads]))
        ).all():
            events.setdefault(event.lead_id, []).append(event)
    replies = [first_reply(lead.status, lead.created_at, events.get(lead.id, ()), schedule) for lead in leads]
    timed = [reply for reply in replies if reply.state == "replied"]
    return FirstReplyTimes(
        enquiries=len(replies),
        working_minutes=tuple(sorted(reply.working_minutes or 0 for reply in timed)),
        elapsed_minutes=tuple(sorted(reply.elapsed_minutes or 0 for reply in timed)),
        waiting=sum(reply.state == "waiting" for reply in replies),
        not_recorded=sum(reply.state == "not_recorded" for reply in replies),
    )


def first_reply_stats(db: Session, *, days: int = 30, now: datetime | None = None) -> FirstReplyStats:
    """The same for the last `days` days, as the day's screen shows it: without demonstration records."""
    end = now or utcnow()
    times = first_reply_times(db, end - timedelta(days=days), end, Lead.source != SYNTHETIC_SOURCE)
    return FirstReplyStats(
        period_days=days,
        enquiries=times.enquiries,
        replied=len(times.working_minutes),
        waiting=times.waiting,
        not_recorded=times.not_recorded,
        median_elapsed_minutes=int(median(times.elapsed_minutes)) if times.elapsed_minutes else None,
        median_working_minutes=int(median(times.working_minutes)) if times.working_minutes else None,
    )
