"""The technical side of the control panel: switches, and the last report of the site check."""

from __future__ import annotations

from datetime import datetime, timedelta
from urllib.parse import urlparse

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.config import Settings
from app.control.models import SiteCheckReport
from app.control.schemas import CheckOut, ModuleOut, TechnicalOut
from app.control.sitecheck import Report
from app.models import utcnow

KEEP_DAYS = 90
STALE_HOURS = 24 * 7
MAX_FINDINGS = 200


def modules(settings: Settings) -> list[ModuleOut]:
    """On or off only: never an address, a key or a limit."""
    return [
        ModuleOut(key=name.removesuffix("_enabled"), enabled=getattr(settings, name))
        for name in (
            "project_configurator_enabled",
            "project_brief_enabled",
            "quote_basket_enabled",
            "quotations_enabled",
            "proposal_documents_enabled",
            "crm_today_enabled",
            "demo_flows_enabled",
            "own_projects_enabled",
            "total_cost_enabled",
            "care_guide_enabled",
            "contact_company_optional",
            "customer_accounts_enabled",
            "commercial_projects_enabled",
            "project_documents_enabled",
            "project_uploads_enabled",
            "project_changes_enabled",
            "client_portal_enabled",
            "analytics_enabled",
        )
    ]


def store(db: Session, report: Report, *, base: str, started_at: datetime) -> SiteCheckReport:
    now = utcnow()
    row = SiteCheckReport(
        started_at=started_at,
        finished_at=now,
        expires_at=now + timedelta(days=KEEP_DAYS),
        complete=report.complete,
        pages=report.pages,
        problems=report.problems,
        host=(urlparse(base).hostname or "")[:120],
        findings={kind: items[:MAX_FINDINGS] for kind, items in sorted(report.findings.items())},
    )
    db.add(row)
    db.commit()
    return row


def technical(db: Session, settings: Settings, now: datetime | None = None) -> TechnicalOut:
    now = now or utcnow()
    newest = select(SiteCheckReport).order_by(SiteCheckReport.finished_at.desc()).limit(1)
    last = db.scalar(newest.where(SiteCheckReport.complete.is_(True)))
    latest = db.scalar(newest)
    age = int((now - last.finished_at).total_seconds() // 3600) if last else 0
    return TechnicalOut(
        modules=modules(settings),
        last_check=CheckOut(
            finished_at=last.finished_at,
            age_hours=age,
            stale=age >= STALE_HOURS,
            host=last.host,
            pages=last.pages,
            problems=last.problems,
            findings=last.findings,
        )
        if last
        else None,
        failed_since=latest.finished_at if latest and not latest.complete else None,
        stale_after_hours=STALE_HOURS,
    )


def purge_expired(db: Session, *, dry_run: bool = False) -> int:
    due = SiteCheckReport.expires_at < utcnow()
    if dry_run:
        return db.scalar(select(func.count()).select_from(SiteCheckReport).where(due)) or 0
    removed = db.execute(delete(SiteCheckReport).where(due)).rowcount
    db.commit()
    return removed
