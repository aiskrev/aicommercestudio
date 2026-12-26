"""Results of the site check. A report holds public addresses and findings about them, never visitor data."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import Boolean, Index, Integer, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models import TZDateTime


class SiteCheckReport(Base):
    __tablename__ = "site_check_reports"
    __table_args__ = (
        Index("ix_site_check_reports_finished", "finished_at"),
        Index("ix_site_check_reports_expires", "expires_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    started_at: Mapped[datetime] = mapped_column(TZDateTime, nullable=False)
    finished_at: Mapped[datetime] = mapped_column(TZDateTime, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(TZDateTime, nullable=False)
    # False when the crawl could not finish: such a report never counts as the last valid one.
    complete: Mapped[bool] = mapped_column(Boolean, nullable=False)
    pages: Mapped[int] = mapped_column(Integer, nullable=False)
    problems: Mapped[int] = mapped_column(Integer, nullable=False)
    host: Mapped[str] = mapped_column(String(120), nullable=False)
    findings: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
