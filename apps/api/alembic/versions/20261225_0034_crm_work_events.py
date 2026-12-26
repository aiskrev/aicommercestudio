"""Work events of an enquiry: replies, manual corrections and approved questions (roadmap AICS-20: A11).

Additive: one append-only table (`lead_work_events`), removed with its lead (`ON DELETE CASCADE`). The API role reads
and adds rows; a trigger refuses to change one, except for the SET NULL of a removed administrator. The runtime role has
no access. Existing rows are not touched and the previous API version keeps working on this schema.

Nothing is filled in for older enquiries: whether they were answered is not known, and the screens say so.

The downgrade refuses to run while anything is recorded: what people wrote down exists nowhere else.

Revision ID: 0034
Revises: 0033
Create Date: 2026-12-25
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0034"
down_revision: str | None = "0033"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

API = "acs_app_api"
RUNTIME = "acs_app_runtime"
TS = sa.DateTime(timezone=True)


def upgrade() -> None:
    op.create_table(
        "lead_work_events",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("lead_id", sa.Uuid(), sa.ForeignKey("leads.id", ondelete="CASCADE"), nullable=False),
        sa.Column("number", sa.Integer(), nullable=False),
        sa.Column("kind", sa.String(16), nullable=False),
        sa.Column("channel", sa.String(16)),
        sa.Column("occurred_at", TS),
        sa.Column("waiting_on", sa.String(8)),
        sa.Column("until", sa.Date()),
        sa.Column("undoes", sa.Integer()),
        sa.Column("body", sa.Text()),
        sa.Column("actor_id", sa.Uuid(), sa.ForeignKey("admin_users.id", ondelete="SET NULL")),
        sa.Column("created_at", TS, nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("lead_id", "number", name="uq_lead_work_events_number"),
        sa.CheckConstraint("number >= 1", name="number"),
        sa.CheckConstraint("kind IN ('reply', 'client_reply', 'correction', 'undo', 'question')", name="kind"),
        sa.CheckConstraint("channel IS NULL OR channel IN ('email', 'phone', 'meeting', 'other')", name="channel"),
        sa.CheckConstraint("waiting_on IS NULL OR waiting_on IN ('client', 'team')", name="waiting_on"),
        sa.CheckConstraint(
            "(kind IN ('reply', 'client_reply')) = (occurred_at IS NOT NULL) AND "
            "(kind IN ('reply', 'client_reply')) = (channel IS NOT NULL)",
            name="exchange",
        ),
        sa.CheckConstraint("(kind = 'correction') = (waiting_on IS NOT NULL)", name="correction"),
        sa.CheckConstraint("until IS NULL OR kind = 'correction'", name="until"),
        sa.CheckConstraint("(kind = 'undo') = (undoes IS NOT NULL)", name="undo"),
        sa.CheckConstraint("undoes IS NULL OR undoes < number", name="undoes"),
        sa.CheckConstraint("body IS NOT NULL OR kind IN ('reply', 'client_reply')", name="body"),
    )
    op.execute(
        """
        CREATE FUNCTION lead_work_events_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF (NEW.id, NEW.lead_id, NEW.number, NEW.kind, NEW.channel, NEW.occurred_at, NEW.waiting_on, NEW.until,
              NEW.undoes, NEW.body, NEW.created_at)
             IS DISTINCT FROM
             (OLD.id, OLD.lead_id, OLD.number, OLD.kind, OLD.channel, OLD.occurred_at, OLD.waiting_on, OLD.until,
              OLD.undoes, OLD.body, OLD.created_at)
             OR (NEW.actor_id IS NOT NULL AND NEW.actor_id IS DISTINCT FROM OLD.actor_id) THEN
            RAISE EXCEPTION 'lead_work_events: entries are append-only' USING ERRCODE = 'check_violation';
          END IF;
          RETURN NEW;
        END $$;
        CREATE TRIGGER trg_lead_work_events_append_only BEFORE UPDATE ON lead_work_events
          FOR EACH ROW EXECUTE FUNCTION lead_work_events_append_only();
        """
    )
    op.execute(f"REVOKE ALL ON lead_work_events FROM {RUNTIME}")
    op.execute(f"REVOKE ALL ON lead_work_events FROM {API}")
    op.execute(f"GRANT SELECT, INSERT ON lead_work_events TO {API}")


def downgrade() -> None:
    events = op.get_bind().execute(sa.text("SELECT count(*) FROM lead_work_events")).scalar_one()
    if events:
        raise RuntimeError(f"{events} recorded work events would be lost; export them before the downgrade")
    op.drop_table("lead_work_events")
    op.execute("DROP FUNCTION IF EXISTS lead_work_events_append_only()")
