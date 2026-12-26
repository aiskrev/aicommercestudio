"""Reports of the site check for the control panel (docs/CONTROL_PANEL.md).

Additive: one table without personal data. The API role reads it and removes expired rows; the check itself runs from the
command line and writes one row.

Revision ID: 0038
Revises: 0037
Create Date: 2026-12-25
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "0038"
down_revision: str | None = "0037"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

API = "acs_app_api"
RUNTIME = "acs_app_runtime"


def upgrade() -> None:
    op.create_table(
        "site_check_reports",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("complete", sa.Boolean(), nullable=False),
        sa.Column("pages", sa.Integer(), nullable=False),
        sa.Column("problems", sa.Integer(), nullable=False),
        sa.Column("host", sa.String(120), nullable=False),
        sa.Column("findings", JSONB(), nullable=False),
    )
    op.create_index("ix_site_check_reports_finished", "site_check_reports", ["finished_at"])
    op.create_index("ix_site_check_reports_expires", "site_check_reports", ["expires_at"])
    op.execute(f"REVOKE ALL ON site_check_reports FROM {RUNTIME}")
    op.execute(f"REVOKE ALL ON site_check_reports FROM {API}")
    op.execute(f"GRANT SELECT, INSERT, DELETE ON site_check_reports TO {API}")


def downgrade() -> None:
    op.drop_table("site_check_reports")
