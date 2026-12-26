"""Request and response models of the admin CRM (docs/ADMIN_CRM.md). Nothing here carries an amount or a conversion."""

from __future__ import annotations

import uuid
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import AfterValidator, AwareDatetime, BaseModel, Field, model_validator
from pydantic_core import PydanticCustomError

from app.ops.workflows import sanitize
from app.schemas import StrictModel

Title = Annotated[str, Field(min_length=1, max_length=200), AfterValidator(sanitize)]


class OwnerIn(StrictModel):
    # None clears the owner. The owner must be an active administrator.
    owner_id: uuid.UUID | None
    # The owner the editor saw (null = nobody). Sent, it refuses to overwrite someone else's choice (409 `owner_stale`).
    expected_owner_id: uuid.UUID | None = None


class TaskIn(StrictModel):
    title: Title
    due_on: date | None = None
    assignee_id: uuid.UUID | None = None


class TaskPatch(StrictModel):
    expected_revision: int = Field(ge=1)
    title: Title | None = None
    due_on: date | None = None
    clear_due: bool = False
    assignee_id: uuid.UUID | None = None
    clear_assignee: bool = False
    state: Literal["open", "done", "cancelled"] | None = None


class PersonOut(BaseModel):
    id: uuid.UUID
    name: str


class TaskOut(BaseModel):
    id: uuid.UUID
    lead_id: uuid.UUID
    # What identifies the enquiry without personal data: its reference and the service.
    lead_reference: str
    lead_service: str
    title: str
    due_on: date | None
    state: Literal["open", "done", "cancelled"]
    overdue: bool
    assignee: PersonOut | None
    created_at: datetime
    done_at: datetime | None
    revision: int


class TaskPage(BaseModel):
    items: list[TaskOut]
    total: int
    page: int
    page_size: int


class StatusCounts(BaseModel):
    NEW: int = 0
    CONTACTED: int = 0
    QUALIFIED: int = 0
    PROPOSAL: int = 0
    WON: int = 0
    LOST: int = 0


class OwnerLoad(BaseModel):
    owner: PersonOut | None
    open_enquiries: int
    open_tasks: int
    overdue_tasks: int


class OverviewOut(BaseModel):
    """Counts of real records only. There is no revenue, no forecast and no conversion rate on purpose."""

    period_days: int
    since: datetime
    enquiries_total: int
    enquiries_in_period: int
    enquiries_by_status: StatusCounts
    unassigned_open_enquiries: int
    open_opportunities: int
    proposals_approved: int
    quotations_pending: int
    quotations_accepted: int
    projects_active: int
    projects_by_status: dict[str, int]
    follow_ups_open: int
    follow_ups_overdue: int
    follow_ups_due_this_week: int
    owners: list[OwnerLoad]


class TimelineItem(BaseModel):
    at: datetime
    kind: Literal["audit", "note", "proposal", "quotation", "project", "task", "work"]
    # A stable key (`lead.status_changed`, `quotation.published`, `task.done`, ...) the page translates.
    action: str
    actor: str | None
    detail: str | None = None
    ref: str | None = None


class ProjectLink(BaseModel):
    id: uuid.UUID
    reference: str
    title: str
    status: str


class QuotationLink(BaseModel):
    id: uuid.UUID
    status: str
    version: int
    published_at: datetime


class CustomerOut(BaseModel):
    """What staff may navigate to from an enquiry: the customer account behind its e-mail, projects and quotations."""

    has_account: bool
    account_verified: bool
    projects: list[ProjectLink]
    quotations: list[QuotationLink]


# --------------------------------------------------------------------------- work on an enquiry, the day's screen

Channel = Literal["email", "phone", "meeting", "other"]
Side = Literal["client", "team"]
WorkText = Annotated[str, Field(max_length=2000), AfterValidator(sanitize)]


class WorkEventIn(StrictModel):
    # The number of the last entry the editor saw (0 = none).
    expected_version: int = Field(ge=0)
    kind: Literal["reply", "client_reply", "correction", "undo", "question"]
    channel: Channel | None = None
    occurred_at: AwareDatetime | None = None
    waiting_on: Side | None = None
    until: date | None = None
    undoes: int | None = Field(default=None, ge=1)
    text: WorkText = ""

    @model_validator(mode="after")
    def _only_what_the_kind_needs(self) -> WorkEventIn:
        exchange = self.kind in ("reply", "client_reply")
        given = (
            (self.channel is not None) == exchange
            and (self.occurred_at is not None) == exchange
            and (self.waiting_on is not None) == (self.kind == "correction")
            and (self.until is None or self.kind == "correction")
            and (self.undoes is not None) == (self.kind == "undo")
        )
        if not given:
            raise PydanticCustomError("work_fields", "The fields do not match the kind of entry.")
        # A correction, an undo and an approved question say nothing without their text.
        if not exchange and len(self.text) < 3:
            raise PydanticCustomError("work_text", "Write a short reason.")
        return self


class WorkEventOut(BaseModel):
    number: int
    kind: Literal["reply", "client_reply", "correction", "undo", "question"]
    channel: Channel | None
    occurred_at: datetime | None
    waiting_on: Side | None
    until: date | None
    undoes: int | None
    # Taken back by a later entry: it stays in the history and no longer counts.
    undone: bool
    text: str | None
    actor: str | None
    created_at: datetime


class CorrectionOut(BaseModel):
    number: int
    waiting_on: Side
    until: date | None
    reason: str


class FirstReplyOut(BaseModel):
    """The first reply a person recorded. The confirmation the site shows after sending is not one."""

    state: Literal["replied", "waiting", "not_recorded"]
    at: datetime | None
    channel: Channel | None
    elapsed_minutes: int | None
    working_minutes: int | None


class WorkOut(BaseModel):
    version: int
    open: bool
    received_at: datetime
    waiting_on: Side | None
    # The manual correction in force.
    correction: CorrectionOut | None
    first_reply: FirstReplyOut
    # The newest first.
    events: list[WorkEventOut]


class QuestionOut(BaseModel):
    code: str
    source: Literal["brief", "unpriced", "missing"]
    text: str


class QuestionDraftOut(BaseModel):
    """A proposed wording in the client's language. Staff copy or approve it; the system sends nothing."""

    locale: Literal["bg", "en"]
    questions: list[QuestionOut]
    text: str


class ReasonOut(BaseModel):
    # A stable key the page translates (`task_overdue`, `no_reply`, ...).
    code: str
    on: date | None
    at: datetime | None
    detail: str | None


class TodayItem(BaseModel):
    lead_id: uuid.UUID
    # What identifies the enquiry without personal data, as in the follow-up list.
    lead_reference: str
    lead_service: str
    lead_status: str
    received_at: datetime
    owner: PersonOut | None
    group: str
    reasons: list[ReasonOut]
    waiting_on: Side | None
    since: datetime
    first_reply: FirstReplyOut
    version: int


class HolidayOut(BaseModel):
    on: date
    bg: str
    en: str


class ScheduleOut(BaseModel):
    """The working schedule in use, so that nobody has to guess what "working time" means on the screen."""

    timezone: str
    # Seven entries, Monday first; each a list of [start, end].
    hours: list[list[tuple[str, str]]]
    working_day: bool
    # The holiday on the current day, and the next ones.
    holiday: HolidayOut | None
    next_holidays: list[HolidayOut]
    # False when the file lists no holidays for the current or the next year that is about to start.
    holidays_known: bool
    quotation_expiring_days: int


class FirstReplyStatsOut(BaseModel):
    period_days: int
    enquiries: int
    replied: int
    waiting: int
    not_recorded: int
    median_elapsed_minutes: int | None
    median_working_minutes: int | None


class TodayOut(BaseModel):
    day: date
    generated_at: datetime
    schedule: ScheduleOut
    # Every group is present, also with 0.
    counts: dict[str, int]
    total: int
    items: list[TodayItem]
    # True when the list is longer than one page of work; the counts always cover everything.
    truncated: bool
    first_reply: FirstReplyStatsOut


class CrmFeatures(BaseModel):
    """Which optional parts of the CRM are switched on; true or false only."""

    today: bool
    proposal_documents: bool
