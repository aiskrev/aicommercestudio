"""Monthly value reports of the AI operations platform (docs/VALUE_REPORT.md).

Additive: one tenant table under row-level security, like every table of the platform. A report version is prepared by
staff, approved by a person and only then read by the client. A trigger keeps the content of a version that is no
longer a draft as it was approved; a correction is the next version. The API login role has no privilege on it (it is
reached through the runtime role, bound to one organisation), and nothing deletes a report except its organisation.

Revision ID: 0037
Revises: 0036
Create Date: 2026-12-25
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "0037"
down_revision: str | None = "0036"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

API = "acs_app_api"
RUNTIME = "acs_app_runtime"
TS = sa.DateTime(timezone=True)


def upgrade() -> None:
    op.create_table(
        "ops_value_reports",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "organization_id", sa.Uuid(), sa.ForeignKey("ops_organizations.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("period", sa.String(7), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False, server_default=sa.text("1")),
        sa.Column("status", sa.String(12), nullable=False, server_default=sa.text("'draft'")),
        sa.Column("inputs", JSONB(), nullable=False),
        sa.Column("payload", JSONB(), nullable=False),
        sa.Column("fingerprint", sa.String(64), nullable=False),
        sa.Column("generated_at", TS, nullable=False, server_default=sa.func.now()),
        sa.Column("generated_by", sa.Uuid(), sa.ForeignKey("admin_users.id", ondelete="SET NULL")),
        sa.Column("correction_reason", sa.String(500)),
        sa.Column("approved_at", TS),
        sa.Column("approved_by", sa.Uuid(), sa.ForeignKey("admin_users.id", ondelete="SET NULL")),
        sa.Column("superseded_at", TS),
        sa.Column("lock_version", sa.Integer(), nullable=False, server_default=sa.text("1")),
        sa.Column("created_at", TS, nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint("organization_id", "period", "version", name="uq_ops_value_reports_version"),
        sa.UniqueConstraint("id", "organization_id", name="uq_ops_value_reports_id_org"),
        sa.CheckConstraint("period ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'", name="period"),
        sa.CheckConstraint("version >= 1", name="version"),
        sa.CheckConstraint("lock_version >= 1", name="lock_version"),
        sa.CheckConstraint("status IN ('draft', 'approved', 'superseded')", name="status"),
        sa.CheckConstraint("(status = 'draft') = (approved_at IS NULL)", name="approval"),
        sa.CheckConstraint("(status = 'superseded') = (superseded_at IS NOT NULL)", name="superseded"),
        sa.CheckConstraint("(version = 1) = (correction_reason IS NULL)", name="correction"),
        sa.CheckConstraint("char_length(fingerprint) = 64", name="fingerprint"),
    )
    op.create_index("ix_ops_value_reports_organization_id", "ops_value_reports", ["organization_id"])
    for status in ("draft", "approved"):
        op.create_index(
            f"uq_ops_value_reports_{status}",
            "ops_value_reports",
            ["organization_id", "period"],
            unique=True,
            postgresql_where=sa.text(f"status = '{status}'"),
        )
    op.execute(
        """
        CREATE FUNCTION ops_value_reports_fixed() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
          IF OLD.status <> 'draft' AND (
            (NEW.organization_id, NEW.period, NEW.version, NEW.inputs, NEW.payload, NEW.fingerprint, NEW.generated_at,
             NEW.approved_at, NEW.correction_reason)
            IS DISTINCT FROM
            (OLD.organization_id, OLD.period, OLD.version, OLD.inputs, OLD.payload, OLD.fingerprint, OLD.generated_at,
             OLD.approved_at, OLD.correction_reason)
            OR NEW.status = 'draft' OR (OLD.status = 'superseded' AND NEW.status <> 'superseded')
          ) THEN
            RAISE EXCEPTION 'ops_value_reports: an approved report does not change' USING ERRCODE = 'check_violation';
          END IF;
          RETURN NEW;
        END $$;
        CREATE TRIGGER trg_ops_value_reports_fixed BEFORE UPDATE ON ops_value_reports
          FOR EACH ROW EXECUTE FUNCTION ops_value_reports_fixed();
        """
    )
    op.execute(
        f"""
        REVOKE ALL ON ops_value_reports FROM {API};
        REVOKE ALL ON ops_value_reports FROM {RUNTIME};
        GRANT SELECT, INSERT, UPDATE ON ops_value_reports TO {RUNTIME};
        ALTER TABLE ops_value_reports ENABLE ROW LEVEL SECURITY;
        CREATE POLICY ops_value_reports_tenant ON ops_value_reports USING (organization_id = ops_current_org())
          WITH CHECK (organization_id = ops_current_org());
        """
    )


def downgrade() -> None:
    approved = op.get_bind().execute(sa.text("SELECT count(*) FROM ops_value_reports WHERE status <> 'draft'"))
    count = approved.scalar_one()
    if count:
        raise RuntimeError(f"{count} approved value reports would be lost; export them before the downgrade")
    op.execute("DROP POLICY ops_value_reports_tenant ON ops_value_reports")
    op.drop_table("ops_value_reports")
    op.execute("DROP FUNCTION ops_value_reports_fixed()")
