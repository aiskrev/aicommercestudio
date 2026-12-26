"""Recording work on an enquiry: replies, corrections, approved questions, and taking an entry back.

Entries are only ever added (docs/ADMIN_CRM.md). Each one carries the version its author saw, so two people who edit
the same enquiry at once cannot overwrite each other: the second one is told to reload. Nothing here sends a message.
"""

from __future__ import annotations

from datetime import datetime, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app import audit
from app.crm import today
from app.crm.models import LeadWorkEvent
from app.crm.schedule import current
from app.crm.schemas import (
    CorrectionOut,
    FirstReplyOut,
    WorkEventIn,
    WorkEventOut,
    WorkOut,
)
from app.crm.service import CrmError
from app.models import AdminUser, Lead, utcnow

# A reply written down now may be a few minutes "ahead" when the two clocks differ.
CLOCK_SKEW = timedelta(minutes=5)
MAX_EVENTS_PER_LEAD = 500


def version(db: Session, lead: Lead) -> int:
    return db.scalar(select(func.max(LeadWorkEvent.number)).where(LeadWorkEvent.lead_id == lead.id)) or 0


def _events(db: Session, lead: Lead) -> list[LeadWorkEvent]:
    return list(
        db.scalars(select(LeadWorkEvent).where(LeadWorkEvent.lead_id == lead.id).order_by(LeadWorkEvent.number)).all()
    )


def first_reply_out(reply: today.FirstReply) -> FirstReplyOut:
    return FirstReplyOut(
        state=reply.state,  # type: ignore[arg-type]
        at=reply.at,
        channel=reply.channel,  # type: ignore[arg-type]
        elapsed_minutes=reply.elapsed_minutes,
        working_minutes=reply.working_minutes,
    )


def work_out(db: Session, lead: Lead) -> WorkOut:
    row = today.lead_row(db, lead)
    events = _events(db, lead)
    undone = {event.undoes for event in events if event.kind == "undo"}
    names: dict[object, str] = {}
    for actor_id in {event.actor_id for event in events if event.actor_id}:
        actor = db.get(AdminUser, actor_id)
        if actor is not None:
            names[actor_id] = actor.full_name
    correction = row.placement.correction
    return WorkOut(
        version=row.version,
        open=lead.status in today.OPEN_STATUSES,
        received_at=lead.created_at,
        waiting_on=row.placement.waiting_on,  # type: ignore[arg-type]
        correction=CorrectionOut(
            number=correction.number,
            waiting_on=correction.waiting_on,  # type: ignore[arg-type]
            until=correction.until,
            reason=correction.body or "",
        )
        if correction is not None
        else None,
        first_reply=first_reply_out(row.reply),
        events=[
            WorkEventOut(
                number=event.number,
                kind=event.kind,  # type: ignore[arg-type]
                channel=event.channel,  # type: ignore[arg-type]
                occurred_at=event.occurred_at,
                waiting_on=event.waiting_on,  # type: ignore[arg-type]
                until=event.until,
                undoes=event.undoes,
                undone=event.number in undone,
                text=event.body,
                actor=names.get(event.actor_id),
                created_at=event.created_at,
            )
            for event in reversed(events)
        ],
    )


def _moment(lead: Lead, occurred_at: datetime | None) -> datetime | None:
    """The form records whole minutes: a reply in the minute the enquiry came in is at the enquiry, not before it."""
    if occurred_at is not None and lead.created_at.replace(second=0, microsecond=0) <= occurred_at < lead.created_at:
        return lead.created_at
    return occurred_at


def _check(db: Session, lead: Lead, payload: WorkEventIn, occurred_at: datetime | None, now: datetime) -> None:
    if occurred_at is not None:
        if occurred_at > now + CLOCK_SKEW:
            raise CrmError(422, "occurred_in_future", "A reply cannot be recorded before it happened.")
        if occurred_at < lead.created_at:
            raise CrmError(422, "occurred_before_enquiry", "The time is before the enquiry was received.")
    if payload.until is not None and payload.until < current().local_day(now):
        raise CrmError(422, "due_in_past", "The date cannot be in the past.")
    if payload.kind == "undo":
        target = db.scalar(
            select(LeadWorkEvent).where(LeadWorkEvent.lead_id == lead.id, LeadWorkEvent.number == payload.undoes)
        )
        already = db.scalar(
            select(LeadWorkEvent.id).where(LeadWorkEvent.lead_id == lead.id, LeadWorkEvent.undoes == payload.undoes)
        )
        if target is None or target.kind == "undo" or already is not None:
            raise CrmError(409, "undo_not_possible", "This entry cannot be taken back.")


def record(
    db: Session, lead: Lead, payload: WorkEventIn, actor: AdminUser, ip_hash: str | None, now: datetime | None = None
) -> LeadWorkEvent:
    """Adds an entry. The caller holds the lead row lock, so the version check cannot race."""
    now = now or utcnow()
    seen = version(db, lead)
    if payload.expected_version != seen:
        raise CrmError(409, "work_stale", "Someone else recorded something here. Reload and try again.")
    if seen >= MAX_EVENTS_PER_LEAD:
        raise CrmError(409, "work_limit", "This enquiry has too many entries.")
    occurred_at = _moment(lead, payload.occurred_at)
    _check(db, lead, payload, occurred_at, now)
    event = LeadWorkEvent(
        lead_id=lead.id,
        number=seen + 1,
        kind=payload.kind,
        channel=payload.channel,
        occurred_at=occurred_at,
        waiting_on=payload.waiting_on,
        until=payload.until,
        undoes=payload.undoes,
        body=payload.text or None,
        actor_id=actor.id,
        created_at=now,
    )
    db.add(event)
    lead.updated_at = now
    db.flush()
    # What kind of entry and which one; never its text.
    audit.record(
        db,
        "lead.work_recorded",
        actor=actor,
        entity_type="lead",
        entity_id=str(lead.id),
        details={"kind": event.kind, "number": event.number, "undoes": event.undoes},
        ip_hash=ip_hash,
    )
    db.commit()
    return event
