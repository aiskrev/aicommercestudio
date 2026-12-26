"""Project brief, repeat protection and optional company on enquiries (roadmap AICS-20: A03, A08, A10).

Expanding only: three nullable columns and one unique index, and `leads.company` may be empty (a consultation from
someone without a company; the setting CONTACT_COMPANY_OPTIONAL decides whether the form allows it). Existing rows are
not touched.

The previous API version keeps working on this schema only while every enquiry has a company. Its `LeadSummaryOut.company`
is a plain `str`, so one enquiry without a company makes it answer 500 to the list of enquiries that contains it and to
that enquiry's own page. Before rolling the API back, fill in the company of those enquiries
(`SELECT id FROM leads WHERE company IS NULL`) or keep the newer API version running.

The downgrade neither invents nor drops data: it refuses to run while an enquiry has no company or carries a project
brief.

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
    bind = op.get_bind()
    missing = bind.execute(sa.text("SELECT count(*) FROM leads WHERE company IS NULL")).scalar_one()
    if missing:
        raise RuntimeError(f"{missing} enquiries have no company; decide what to do with them before the downgrade")
    briefs = bind.execute(sa.text("SELECT count(*) FROM leads WHERE project_brief IS NOT NULL")).scalar_one()
    if briefs:
        raise RuntimeError(f"{briefs} enquiries carry a project brief; export the briefs before the downgrade")
    op.alter_column("leads", "company", existing_type=sa.String(160), nullable=False)
    op.drop_index("uq_leads_submission_key_hash", table_name="leads")
    op.drop_column("leads", "submission_fingerprint")
    op.drop_column("leads", "submission_key_hash")
    op.drop_column("leads", "project_brief")
