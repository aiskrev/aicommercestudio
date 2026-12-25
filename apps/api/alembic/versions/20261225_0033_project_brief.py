"""Project brief, repeat protection and optional company on enquiries (roadmap AICS-20: A03, A08, A10).

Expanding only: three nullable columns and one unique index, and `leads.company` may be empty (a consultation from
someone without a company; the setting CONTACT_COMPANY_OPTIONAL decides whether the form allows it). Existing rows are
not touched. The previous API version keeps working on this schema.

The downgrade never invents data: it refuses to run while an enquiry without a company exists.

Revision ID: 0033
Revises: 0032
Create Date: 2026-12-25
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision: str = "0033"
down_revision: str | None = "0032"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("leads", sa.Column("project_brief", JSONB, nullable=True))
    op.add_column("leads", sa.Column("submission_key_hash", sa.String(64), nullable=True))
    op.add_column("leads", sa.Column("submission_fingerprint", sa.String(64), nullable=True))
    op.create_index("uq_leads_submission_key_hash", "leads", ["submission_key_hash"], unique=True)
    op.alter_column("leads", "company", existing_type=sa.String(160), nullable=True)


def downgrade() -> None:
    missing = op.get_bind().execute(sa.text("SELECT count(*) FROM leads WHERE company IS NULL")).scalar_one()
    if missing:
        raise RuntimeError(f"{missing} enquiries have no company; decide what to do with them before the downgrade")
    op.alter_column("leads", "company", existing_type=sa.String(160), nullable=False)
    op.drop_index("uq_leads_submission_key_hash", table_name="leads")
    op.drop_column("leads", "submission_fingerprint")
    op.drop_column("leads", "submission_key_hash")
    op.drop_column("leads", "project_brief")
