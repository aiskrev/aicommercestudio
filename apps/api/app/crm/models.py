"""Follow-up tasks and work events of an enquiry (docs/ADMIN_CRM.md).

The admin CRM is the existing admin (leads, opportunities, proposals, quotations, projects) with an owner on every lead,
follow-up tasks, the work events of an enquiry, and read-only views (overview, timeline, export) over existing data.
A task hangs off a lead with `ON DELETE CASCADE`, so an erasure request or the lead retention policy removes it with the
lead. A task is a short plain-text title and a date: no personal data of the customer.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime

from sqlalchemy import CheckConstraint, Date, ForeignKey, Index, Integer, String, Text, UniqueConstraint, Uuid, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models import TZDateTime, utcnow

TASK_STATES = ("open", "done", "cancelled")
WORK_KINDS = ("reply", "client_reply", "correction", "undo", "question")
WORK_CHANNELS = ("email", "phone", "meeting", "other")


class LeadTask(Base):
    __tablename__ = "lead_tasks"
    __table_args__ = (
        CheckConstraint("state IN ('open', 'done', 'cancelled')", name="state"),
        CheckConstraint("revision >= 1", name="revision"),
        # Only a finished task carries a completion time.
        CheckConstraint("(state = 'done') = (done_at IS NOT NULL)", name="done"),
        Index("ix_lead_tasks_lead", "lead_id", "created_at"),
        Index("ix_lead_tasks_state_due", "state", "due_on"),
        Index("ix_lead_tasks_assignee", "assignee_id", "state"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    lead_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("leads.id", ondelete="CASCADE"), nullable=False)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    due_on: Mapped[date | None] = mapped_column(Date, nullable=True)
    state: Mapped[str] = mapped_column(String(10), nullable=False, default="open", server_default=text("'open'"))
    assignee_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("admin_users.id", ondelete="SET NULL"), nullable=True
    )
    created_by_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("admin_users.id", ondelete="SET NULL"), nullable=True
    )
    done_by_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("admin_users.id", ondelete="SET NULL"), nullable=True
    )
    done_at: Mapped[datetime | None] = mapped_column(TZDateTime, nullable=True)
    revision: Mapped[int] = mapped_column(Integer, nullable=False, default=1, server_default=text("1"))
    created_at: Mapped[datetime] = mapped_column(TZDateTime, nullable=False, default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(TZDateTime, nullable=False, default=utcnow, onupdate=utcnow)


class LeadWorkEvent(Base):
    """What a person recorded about the work on an enquiry (append-only; a trigger refuses UPDATE, migration 0034).

    `reply` and `client_reply` are real exchanges with the client, `correction` sets by hand who is expected to act,
    `question` is an approved wording that staff send themselves, and `undo` takes back an earlier entry without
    removing it. The number of the last event is the version an editor has to have seen before adding another one.
    """

    __tablename__ = "lead_work_events"
    __table_args__ = (
        UniqueConstraint("lead_id", "number", name="uq_lead_work_events_number"),
        CheckConstraint("number >= 1", name="number"),
        CheckConstraint("kind IN ('reply', 'client_reply', 'correction', 'undo', 'question')", name="kind"),
        CheckConstraint("channel IS NULL OR channel IN ('email', 'phone', 'meeting', 'other')", name="channel"),
        CheckConstraint("waiting_on IS NULL OR waiting_on IN ('client', 'team')", name="waiting_on"),
        # Each kind carries exactly what it needs, so a row can never say two things.
        CheckConstraint(
            "(kind IN ('reply', 'client_reply')) = (occurred_at IS NOT NULL) AND "
            "(kind IN ('reply', 'client_reply')) = (channel IS NOT NULL)",
            name="exchange",
        ),
        CheckConstraint("(kind = 'correction') = (waiting_on IS NOT NULL)", name="correction"),
        CheckConstraint("until IS NULL OR kind = 'correction'", name="until"),
        CheckConstraint("(kind = 'undo') = (undoes IS NOT NULL)", name="undo"),
        CheckConstraint("undoes IS NULL OR undoes < number", name="undoes"),
        CheckConstraint("body IS NOT NULL OR kind IN ('reply', 'client_reply')", name="body"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    lead_id: Mapped[uuid.UUID] = mapped_column(Uuid, ForeignKey("leads.id", ondelete="CASCADE"), nullable=False)
    number: Mapped[int] = mapped_column(Integer, nullable=False)
    kind: Mapped[str] = mapped_column(String(16), nullable=False)
    channel: Mapped[str | None] = mapped_column(String(16), nullable=True)
    # When the exchange itself took place, which may be earlier than when it was written down.
    occurred_at: Mapped[datetime | None] = mapped_column(TZDateTime, nullable=True)
    waiting_on: Mapped[str | None] = mapped_column(String(8), nullable=True)
    until: Mapped[date | None] = mapped_column(Date, nullable=True)
    undoes: Mapped[int | None] = mapped_column(Integer, nullable=True)
    # The reason of a correction or an undo, a short note on an exchange, or the approved wording of a question.
    body: Mapped[str | None] = mapped_column(Text, nullable=True)
    actor_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("admin_users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(TZDateTime, nullable=False, default=utcnow)
