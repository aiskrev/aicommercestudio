"""What was reviewed, what answers which criterion, scope changes and the handover list (docs/COMMERCIAL_PROJECTS.md).

All four belong to one commercial project and are reached only through it. The accepted quotation, the approved proposal
version and `commercial_projects.scope` are never written from here: a scope change is a record beside the accepted
scope, not an edit of it.
"""

from __future__ import annotations

import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import CheckConstraint, ForeignKey, Index, Integer, Numeric, String, Text, UniqueConstraint, Uuid, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models import TZDateTime, utcnow

CHANGE_STATES = ("draft", "proposed", "agreed", "declined", "withdrawn")
PRICE_KINDS = ("none", "increase", "decrease", "to_be_quoted")
TIME_KINDS = ("none", "longer", "shorter", "unknown")
#: The handover list has exactly these lines, in this order.
HANDOVER_KEYS = ("code", "domain", "access", "instructions", "tests", "backups", "support_owner", "limitations")
HANDOVER_STATES = ("pending", "ready", "handed_over", "not_applicable")
HANDOVER_HOLDERS = ("client", "studio", "shared", "third_party")


def _in(column: str, values: tuple[str, ...]) -> str:
    return f"{column} IN ({', '.join(repr(value) for value in values)})"


class DocumentReview(Base):
    """The last version of a document one member marked as reviewed. A reading mark, not an approval."""

    __tablename__ = "document_reviews"
    __table_args__ = (
        UniqueConstraint("document_id", "account_id", name="uq_document_reviews_member"),
        CheckConstraint("version >= 1", name="version"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    document_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("project_documents.id", ondelete="CASCADE"), nullable=False
    )
    account_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("customer_accounts.id", ondelete="CASCADE"), nullable=False
    )
    version: Mapped[int] = mapped_column(Integer, nullable=False)
    reviewed_at: Mapped[datetime] = mapped_column(TZDateTime, nullable=False, default=utcnow)


class ProjectResultLink(Base):
    """A document or a stage that answers one acceptance criterion of the project's scope copy (by its position)."""

    __tablename__ = "project_result_links"
    __table_args__ = (
        CheckConstraint("criterion >= 0", name="criterion"),
        CheckConstraint("(document_id IS NULL) <> (milestone_id IS NULL)", name="one_result"),
        Index(
            "uq_project_result_links_document",
            "project_id",
            "criterion",
            "document_id",
            unique=True,
            postgresql_where=text("document_id IS NOT NULL"),
        ),
        Index(
            "uq_project_result_links_milestone",
            "project_id",
            "criterion",
            "milestone_id",
            unique=True,
            postgresql_where=text("milestone_id IS NOT NULL"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("commercial_projects.id", ondelete="CASCADE"), nullable=False
    )
    criterion: Mapped[int] = mapped_column(Integer, nullable=False)
    document_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("project_documents.id", ondelete="CASCADE"), nullable=True
    )
    milestone_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("project_milestones.id", ondelete="CASCADE"), nullable=True
    )
    created_by_admin_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("admin_users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(TZDateTime, nullable=False, default=utcnow)


class ProjectChange(Base):
    """One proposed change of scope with its effect on scope, price and time. Fixed from the moment it is proposed."""

    __tablename__ = "project_changes"
    __table_args__ = (
        UniqueConstraint("project_id", "number", name="uq_project_changes_number"),
        CheckConstraint("number >= 1", name="number"),
        CheckConstraint("revision >= 1", name="revision"),
        CheckConstraint(_in("state", CHANGE_STATES), name="state"),
        CheckConstraint(_in("price_kind", PRICE_KINDS), name="price_kind"),
        CheckConstraint(_in("time_kind", TIME_KINDS), name="time_kind"),
        # An amount exists exactly when the change says the price goes up or down; the same for the days.
        CheckConstraint(
            "(price_kind IN ('increase', 'decrease')) = (price_amount IS NOT NULL) "
            "AND (price_amount IS NULL OR price_amount > 0)",
            name="price",
        ),
        CheckConstraint(
            "(time_kind IN ('longer', 'shorter')) = (time_days IS NOT NULL) AND (time_days IS NULL OR time_days > 0)",
            name="time",
        ),
        CheckConstraint("(state IN ('agreed', 'declined')) = (decided_at IS NOT NULL)", name="decided"),
        # A second click on "save" finds the open change instead of creating another one.
        Index(
            "uq_project_changes_open_title",
            "project_id",
            "title",
            unique=True,
            postgresql_where=text("state IN ('draft', 'proposed')"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("commercial_projects.id", ondelete="CASCADE"), nullable=False
    )
    number: Mapped[int] = mapped_column(Integer, nullable=False)
    #: The customer's request that led to it, when there was one.
    request_event_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("project_events.id", ondelete="SET NULL"), nullable=True
    )
    #: The version of the accepted scope this change is measured against.
    base_scope_version: Mapped[int | None] = mapped_column(Integer, nullable=True)
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    reason: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    scope_impact: Mapped[str] = mapped_column(Text, nullable=False)
    price_kind: Mapped[str] = mapped_column(String(12), nullable=False, default="none")
    price_amount: Mapped[Decimal | None] = mapped_column(Numeric(10, 2), nullable=True)
    time_kind: Mapped[str] = mapped_column(String(8), nullable=False, default="none")
    time_days: Mapped[int | None] = mapped_column(Integer, nullable=True)
    state: Mapped[str] = mapped_column(String(10), nullable=False, default="draft")
    revision: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    created_by_admin_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("admin_users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(TZDateTime, nullable=False, default=utcnow)
    proposed_at: Mapped[datetime | None] = mapped_column(TZDateTime, nullable=True)
    decided_by_account_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("customer_accounts.id", ondelete="SET NULL"), nullable=True
    )
    decided_at: Mapped[datetime | None] = mapped_column(TZDateTime, nullable=True)
    decision_note: Mapped[str | None] = mapped_column(Text, nullable=True)


class ProjectHandoverItem(Base):
    """One line of the handover list: a state and who holds it, never a password, key or link with credentials."""

    __tablename__ = "project_handover_items"
    __table_args__ = (
        UniqueConstraint("project_id", "key", name="uq_project_handover_items_key"),
        CheckConstraint(_in("key", HANDOVER_KEYS), name="key"),
        CheckConstraint(_in("state", HANDOVER_STATES), name="state"),
        CheckConstraint(_in("holder", HANDOVER_HOLDERS), name="holder"),
    )

    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True, default=uuid.uuid4)
    project_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("commercial_projects.id", ondelete="CASCADE"), nullable=False
    )
    key: Mapped[str] = mapped_column(String(16), nullable=False)
    state: Mapped[str] = mapped_column(String(16), nullable=False, default="pending")
    holder: Mapped[str] = mapped_column(String(12), nullable=False, default="studio")
    note: Mapped[str | None] = mapped_column(String(300), nullable=True)
    #: For staff only; no customer model has a field for it.
    internal_note: Mapped[str | None] = mapped_column(String(500), nullable=True)
    document_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("project_documents.id", ondelete="SET NULL"), nullable=True
    )
    updated_by_admin_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid, ForeignKey("admin_users.id", ondelete="SET NULL"), nullable=True
    )
    updated_at: Mapped[datetime] = mapped_column(TZDateTime, nullable=False, default=utcnow)
