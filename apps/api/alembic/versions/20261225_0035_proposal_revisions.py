"""New versions of an approved proposal, staff notes on a version, superseded quotations (roadmap AICS-20: A12).

Expanding only: three nullable columns, one check and one partial unique index. Existing rows are not touched. The previous
API version keeps working on this schema as long as nobody has used the new sections or notes.

The downgrade never loses text in silence: it refuses to run while a version carries staff notes or one of the sections
the previous release cannot read (`need`, `facts`, `support`, `questions`), here or in a project copied from it.

Revision ID: 0035
Revises: 0034
Create Date: 2026-12-25
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0035"
down_revision: str | None = "0034"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

FIELDS = "proposal_id, number, origin, content, change_note, created_at"


def _append_only(fields: str) -> str:
    new = ", ".join(f"NEW.{name.strip()}" for name in fields.split(","))
    old = ", ".join(f"OLD.{name.strip()}" for name in fields.split(","))
    return f"""
        CREATE OR REPLACE FUNCTION lead_proposal_versions_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF ({new}) IS DISTINCT FROM ({old})
             OR (NEW.author_id IS NOT NULL AND NEW.author_id IS DISTINCT FROM OLD.author_id) THEN
            RAISE EXCEPTION 'lead_proposal_versions: versions are append-only' USING ERRCODE = 'check_violation';
          END IF;
          RETURN NEW;
        END $$;
        """


def upgrade() -> None:
    op.add_column("lead_proposal_versions", sa.Column("internal_notes", sa.Text(), nullable=True))
    op.execute(_append_only(f"{FIELDS}, internal_notes"))

    op.add_column(
        "lead_proposals",
        sa.Column("supersedes_id", sa.Uuid(), sa.ForeignKey("lead_proposals.id", ondelete="SET NULL"), nullable=True),
    )
    op.create_index(
        "uq_lead_proposals_open_revision",
        "lead_proposals",
        ["supersedes_id"],
        unique=True,
        postgresql_where=sa.text("status IN ('draft', 'in_review', 'rejected')"),
    )

    op.add_column(
        "quotations",
        sa.Column("superseded_by_id", sa.Uuid(), sa.ForeignKey("quotations.id", ondelete="SET NULL"), nullable=True),
    )
    op.create_check_constraint("superseded", "quotations", "superseded_by_id IS NULL OR status = 'withdrawn'")


def downgrade() -> None:
    used = (
        op.get_bind()
        .execute(
            sa.text(
                "SELECT (SELECT count(*) FROM lead_proposal_versions WHERE internal_notes IS NOT NULL "
                "OR jsonb_exists_any(content, array['need', 'facts', 'support', 'questions'])) "
                "+ (SELECT count(*) FROM commercial_projects "
                "WHERE jsonb_exists_any(scope, array['need', 'facts', 'support', 'questions']))"
            )
        )
        .scalar_one()
    )
    if used:
        raise RuntimeError(f"{used} proposal versions or projects use the newer sections or notes; export them first")
    op.drop_constraint("superseded", "quotations", type_="check")
    op.drop_column("quotations", "superseded_by_id")
    op.drop_index("uq_lead_proposals_open_revision", table_name="lead_proposals")
    op.drop_column("lead_proposals", "supersedes_id")
    op.execute(_append_only(FIELDS))
    op.drop_column("lead_proposal_versions", "internal_notes")
