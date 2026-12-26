"""Project delivery: who a stage waits for, reviews, results per criterion, scope changes and the handover list.

Expanding only: two columns on `project_milestones` with a default for the existing rows, one nullable column on
`commercial_projects` and four new tables that belong to a project or to one of its documents. No existing row is
rewritten and the previous API version keeps working on this schema. The runtime role has no access; the API role gets
the rights the code uses (reading marks and result links can be removed, changes and handover lines cannot).

The downgrade drops the new tables and columns; it refuses to run while any of them holds something a person wrote or
marked (scope changes, handover lists, result links, review marks, what a stage waits for), because it exists nowhere
else.

Revision ID: 0036
Revises: 0035
Create Date: 2026-12-25
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0036"
down_revision: str | None = "0035"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

API = "acs_app_api"
RUNTIME = "acs_app_runtime"
TS = sa.DateTime(timezone=True)

WAITING_ON = ("none", "client", "third_party")
CHANGE_STATES = ("draft", "proposed", "agreed", "declined", "withdrawn")
PRICE_KINDS = ("none", "increase", "decrease", "to_be_quoted")
TIME_KINDS = ("none", "longer", "shorter", "unknown")
HANDOVER_KEYS = ("code", "domain", "access", "instructions", "tests", "backups", "support_owner", "limitations")
HANDOVER_STATES = ("pending", "ready", "handed_over", "not_applicable")
HANDOVER_HOLDERS = ("client", "studio", "shared", "third_party")


def _in(column: str, values: tuple[str, ...]) -> str:
    return f"{column} IN ({', '.join(repr(value) for value in values)})"


def _project() -> sa.Column:
    return sa.Column(
        "project_id", sa.Uuid(), sa.ForeignKey("commercial_projects.id", ondelete="CASCADE"), nullable=False
    )


def _admin(name: str) -> sa.Column:
    return sa.Column(name, sa.Uuid(), sa.ForeignKey("admin_users.id", ondelete="SET NULL"))


def upgrade() -> None:
    op.add_column(
        "project_milestones",
        sa.Column("waiting_on", sa.String(12), nullable=False, server_default=sa.text("'none'")),
    )
    op.add_column("project_milestones", sa.Column("dependency", sa.String(300)))
    op.create_check_constraint(
        op.f("ck_project_milestones_waiting_on"), "project_milestones", _in("waiting_on", WAITING_ON)
    )
    op.add_column("commercial_projects", sa.Column("handover_published_at", TS))

    op.create_table(
        "document_reviews",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("document_id", sa.Uuid(), sa.ForeignKey("project_documents.id", ondelete="CASCADE"), nullable=False),
        sa.Column("account_id", sa.Uuid(), sa.ForeignKey("customer_accounts.id", ondelete="CASCADE"), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("reviewed_at", TS, nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("document_id", "account_id", name="uq_document_reviews_member"),
        sa.CheckConstraint("version >= 1", name="version"),
    )

    op.create_table(
        "project_result_links",
        sa.Column("id", sa.Uuid(), primary_key=True),
        _project(),
        sa.Column("criterion", sa.Integer(), nullable=False),
        sa.Column("document_id", sa.Uuid(), sa.ForeignKey("project_documents.id", ondelete="CASCADE")),
        sa.Column("milestone_id", sa.Uuid(), sa.ForeignKey("project_milestones.id", ondelete="CASCADE")),
        _admin("created_by_admin_id"),
        sa.Column("created_at", TS, nullable=False, server_default=sa.func.now()),
        sa.CheckConstraint("criterion >= 0", name="criterion"),
        sa.CheckConstraint("(document_id IS NULL) <> (milestone_id IS NULL)", name="one_result"),
    )
    for name in ("document", "milestone"):
        op.create_index(
            f"uq_project_result_links_{name}",
            "project_result_links",
            ["project_id", "criterion", f"{name}_id"],
            unique=True,
            postgresql_where=sa.text(f"{name}_id IS NOT NULL"),
        )

    op.create_table(
        "project_changes",
        sa.Column("id", sa.Uuid(), primary_key=True),
        _project(),
        sa.Column("number", sa.Integer(), nullable=False),
        sa.Column("request_event_id", sa.Uuid(), sa.ForeignKey("project_events.id", ondelete="SET NULL")),
        sa.Column("base_scope_version", sa.Integer()),
        sa.Column("title", sa.String(200), nullable=False),
        sa.Column("reason", sa.String(1000)),
        sa.Column("scope_impact", sa.Text(), nullable=False),
        sa.Column("price_kind", sa.String(12), nullable=False, server_default=sa.text("'none'")),
        sa.Column("price_amount", sa.Numeric(10, 2)),
        sa.Column("time_kind", sa.String(8), nullable=False, server_default=sa.text("'none'")),
        sa.Column("time_days", sa.Integer()),
        sa.Column("state", sa.String(10), nullable=False, server_default=sa.text("'draft'")),
        sa.Column("revision", sa.Integer(), nullable=False, server_default=sa.text("1")),
        _admin("created_by_admin_id"),
        sa.Column("created_at", TS, nullable=False, server_default=sa.func.now()),
        sa.Column("proposed_at", TS),
        sa.Column("decided_by_account_id", sa.Uuid(), sa.ForeignKey("customer_accounts.id", ondelete="SET NULL")),
        sa.Column("decided_at", TS),
        sa.Column("decision_note", sa.Text()),
        sa.UniqueConstraint("project_id", "number", name="uq_project_changes_number"),
        sa.CheckConstraint("number >= 1", name="number"),
        sa.CheckConstraint("revision >= 1", name="revision"),
        sa.CheckConstraint(_in("state", CHANGE_STATES), name="state"),
        sa.CheckConstraint(_in("price_kind", PRICE_KINDS), name="price_kind"),
        sa.CheckConstraint(_in("time_kind", TIME_KINDS), name="time_kind"),
        sa.CheckConstraint(
            "(price_kind IN ('increase', 'decrease')) = (price_amount IS NOT NULL) "
            "AND (price_amount IS NULL OR price_amount > 0)",
            name="price",
        ),
        sa.CheckConstraint(
            "(time_kind IN ('longer', 'shorter')) = (time_days IS NOT NULL) AND (time_days IS NULL OR time_days > 0)",
            name="time",
        ),
        sa.CheckConstraint("(state IN ('agreed', 'declined')) = (decided_at IS NOT NULL)", name="decided"),
    )
    op.create_index(
        "uq_project_changes_open_title",
        "project_changes",
        ["project_id", "title"],
        unique=True,
        postgresql_where=sa.text("state IN ('draft', 'proposed')"),
    )

    op.create_table(
        "project_handover_items",
        sa.Column("id", sa.Uuid(), primary_key=True),
        _project(),
        sa.Column("key", sa.String(16), nullable=False),
        sa.Column("state", sa.String(16), nullable=False, server_default=sa.text("'pending'")),
        sa.Column("holder", sa.String(12), nullable=False, server_default=sa.text("'studio'")),
        sa.Column("note", sa.String(300)),
        sa.Column("internal_note", sa.String(500)),
        sa.Column("document_id", sa.Uuid(), sa.ForeignKey("project_documents.id", ondelete="SET NULL")),
        _admin("updated_by_admin_id"),
        sa.Column("updated_at", TS, nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("project_id", "key", name="uq_project_handover_items_key"),
        sa.CheckConstraint(_in("key", HANDOVER_KEYS), name="key"),
        sa.CheckConstraint(_in("state", HANDOVER_STATES), name="state"),
        sa.CheckConstraint(_in("holder", HANDOVER_HOLDERS), name="holder"),
    )

    for table in ("document_reviews", "project_result_links", "project_changes", "project_handover_items"):
        op.execute(f"REVOKE ALL ON {table} FROM {RUNTIME}")
        op.execute(f"REVOKE ALL ON {table} FROM {API}")
    op.execute(f"GRANT SELECT, INSERT, UPDATE, DELETE ON document_reviews, project_result_links TO {API}")
    op.execute(f"GRANT SELECT, INSERT, UPDATE ON project_changes, project_handover_items TO {API}")


#: What the older schema has no place for, in the words of the refusal.
RECORDED = {
    "scope changes": "project_changes",
    "handover lines": "project_handover_items",
    "published handover lists": "commercial_projects WHERE handover_published_at IS NOT NULL",
    "result links": "project_result_links",
    "document review marks": "document_reviews",
    "stages with a dependency": "project_milestones WHERE waiting_on <> 'none' OR dependency IS NOT NULL",
}


def downgrade() -> None:
    bind = op.get_bind()
    counts = {
        name: bind.execute(sa.text(f"SELECT count(*) FROM {rows}")).scalar_one()  # noqa: S608 - fixed names
        for name, rows in RECORDED.items()
    }
    lost = ", ".join(f"{count} {name}" for name, count in counts.items() if count)
    if lost:
        raise RuntimeError(f"{lost} would be lost; export them before the downgrade")
    op.drop_table("project_handover_items")
    op.drop_index("uq_project_changes_open_title", table_name="project_changes")
    op.drop_table("project_changes")
    op.drop_index("uq_project_result_links_milestone", table_name="project_result_links")
    op.drop_index("uq_project_result_links_document", table_name="project_result_links")
    op.drop_table("project_result_links")
    op.drop_table("document_reviews")
    op.drop_column("commercial_projects", "handover_published_at")
    op.drop_constraint(op.f("ck_project_milestones_waiting_on"), "project_milestones", type_="check")
    op.drop_column("project_milestones", "dependency")
    op.drop_column("project_milestones", "waiting_on")
