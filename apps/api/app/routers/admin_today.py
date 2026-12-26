"""The day's work and the record of exchanges on an enquiry (docs/ADMIN_CRM.md).

Off by default (`CRM_TODAY_ENABLED`): while off, every route here except `/crm/features` answers 404. Every route needs
the `admin` role, like leads. Nothing here sends a message: a reply is recorded after a person has sent it, and a
proposed question is a text to copy.
"""

from __future__ import annotations

import uuid
from datetime import timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request, Response, status

from app.config import get_settings
from app.crm import questions, service, today, work
from app.crm.schedule import Holiday, Schedule, current
from app.crm.schemas import (
    CrmFeatures,
    FirstReplyStatsOut,
    HolidayOut,
    QuestionDraftOut,
    QuestionOut,
    ReasonOut,
    ScheduleOut,
    TodayItem,
    TodayOut,
    WorkEventIn,
    WorkOut,
)
from app.deps import Admin, DbSession, client_ip_hash
from app.errors import ApiError
from app.models import AdminUser, utcnow
from app.routers.admin_crm import _lead, _no_store, _raise

MAX_ITEMS = 200
# How early the screen warns that the holidays of the next year are missing.
HOLIDAYS_AHEAD = timedelta(days=45)


def require_enabled() -> None:
    if not get_settings().crm_today_enabled:
        raise ApiError(status.HTTP_404_NOT_FOUND, "Not found.", "not_found")


router = APIRouter(prefix="/api/admin", tags=["admin-crm"])
ENABLED = [Depends(require_enabled)]


@router.get("/crm/features", response_model=CrmFeatures, summary="Which optional parts of the CRM are switched on")
def features(ctx: Admin, response: Response) -> CrmFeatures:
    _no_store(response)
    settings = get_settings()
    return CrmFeatures(today=settings.crm_today_enabled, proposal_documents=settings.proposal_documents_enabled)


def _holiday(holiday: Holiday) -> HolidayOut:
    return HolidayOut(on=holiday.day, bg=holiday.bg, en=holiday.en)


def schedule_out(schedule: Schedule, day) -> ScheduleOut:
    upcoming = sorted((h for h in schedule.holidays.values() if h.day > day), key=lambda h: h.day)
    needed = {day.year, (day + HOLIDAYS_AHEAD).year}
    return ScheduleOut(
        timezone=schedule.zone.key,
        hours=[
            [(start.isoformat("minutes"), end.isoformat("minutes")) for start, end in windows]
            for windows in schedule.hours
        ],
        working_day=schedule.is_working_day(day),
        holiday=_holiday(schedule.holidays[day]) if day in schedule.holidays else None,
        next_holidays=[_holiday(holiday) for holiday in upcoming[:3]],
        holidays_known=needed <= schedule.years,
        quotation_expiring_days=schedule.quotation_expiring_days,
    )


@router.get(
    "/crm/today",
    response_model=TodayOut,
    dependencies=ENABLED,
    summary="Open enquiries grouped by what they need today, each with the reasons",
)
def day_screen(
    ctx: Admin,
    db: DbSession,
    response: Response,
    owner: Annotated[str | None, Query(pattern=r"^(none|me|[0-9a-fA-F-]{36})$")] = None,
    group: Literal[
        "unassigned_new", "overdue", "quotation_expiring", "waiting_team", "missing_next_step", "waiting_client"
    ]
    | None = None,
) -> TodayOut:
    _no_store(response)
    now = utcnow()
    schedule = current()
    if owner not in (None, "none", "me"):
        try:
            uuid.UUID(owner)
        except ValueError as exc:
            raise ApiError(status.HTTP_422_UNPROCESSABLE_CONTENT, "Unknown owner.", "validation_error") from exc
    rows = today.today_rows(db, owner=str(ctx.user.id) if owner == "me" else owner, now=now)
    counts = today.count_groups(rows)
    shown = [row for row in rows if group is None or row.placement.group == group]
    owners = {row.lead.owner_id for row in shown[:MAX_ITEMS] if row.lead.owner_id}
    people = {admin.id: service.person(admin) for admin in db.query(AdminUser).filter(AdminUser.id.in_(owners)).all()}
    stats = today.first_reply_stats(db, now=now)
    return TodayOut(
        day=schedule.local_day(now),
        generated_at=now,
        schedule=schedule_out(schedule, schedule.local_day(now)),
        counts=counts,
        total=len(rows),
        items=[
            TodayItem(
                lead_id=row.lead.id,
                lead_reference=row.lead.reference,
                lead_service=row.lead.service,
                lead_status=row.lead.status,
                received_at=row.lead.created_at,
                owner=people.get(row.lead.owner_id),
                group=row.placement.group,
                reasons=[ReasonOut(code=r.code, on=r.on, at=r.at, detail=r.detail) for r in row.placement.reasons],
                waiting_on=row.placement.waiting_on,  # type: ignore[arg-type]
                since=row.placement.since,
                first_reply=work.first_reply_out(row.reply),
                version=row.version,
            )
            for row in shown[:MAX_ITEMS]
        ],
        truncated=len(shown) > MAX_ITEMS,
        first_reply=FirstReplyStatsOut(**vars(stats)),
    )


@router.get(
    "/leads/{lead_id}/work",
    response_model=WorkOut,
    dependencies=ENABLED,
    summary="Replies, corrections and approved questions of an enquiry, with the version to send back",
)
def get_work(lead_id: uuid.UUID, ctx: Admin, db: DbSession, response: Response) -> WorkOut:
    _no_store(response)
    return work.work_out(db, _lead(db, lead_id))


@router.post(
    "/leads/{lead_id}/work",
    status_code=status.HTTP_201_CREATED,
    response_model=WorkOut,
    dependencies=ENABLED,
    responses={409: {"description": "`expected_version` is stale, or the entry cannot be taken back"}},
    summary="Record a reply, a correction, an approved question, or take an entry back; sends nothing",
)
def add_work(lead_id: uuid.UUID, payload: WorkEventIn, request: Request, ctx: Admin, db: DbSession) -> WorkOut:
    lead = _lead(db, lead_id, lock=True)
    try:
        work.record(db, lead, payload, ctx.user, client_ip_hash(request))
    except service.CrmError as exc:
        db.rollback()
        raise _raise(exc) from exc
    return work.work_out(db, lead)


@router.get(
    "/leads/{lead_id}/next-question",
    response_model=QuestionDraftOut,
    dependencies=ENABLED,
    summary="A proposed next question in the client's language, to copy or approve; sends nothing",
)
def next_question(lead_id: uuid.UUID, ctx: Admin, db: DbSession, response: Response) -> QuestionDraftOut:
    _no_store(response)
    lead = _lead(db, lead_id)
    found, text = questions.draft(lead)
    return QuestionDraftOut(
        locale=questions.language(lead),
        questions=[QuestionOut(code=q.code, source=q.source, text=q.text) for q in found],
        text=text,
    )
