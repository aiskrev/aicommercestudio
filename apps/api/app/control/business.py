"""Business figures for the owner (docs/CONTROL_PANEL.md).

Every figure is counted from records that exist. What a client might pay, what they accepted, what was invoiced and what
was received are four different figures, and one without a source says so instead of showing zero. Demonstration records
(the seeded ones and those sent from an address that cannot belong to anyone, RFC 2606) are left out and counted apart.
"""

from __future__ import annotations

import csv
import io
from collections.abc import Iterable
from datetime import date, datetime, time, timedelta
from statistics import median
from zoneinfo import ZoneInfo

from sqlalchemy import and_, func, not_, or_, select
from sqlalchemy.orm import Session

from app.billing.models import BillingSubscription
from app.config import Settings
from app.control.schemas import BusinessOut, Cohort, Gap, Metric, QuotationRow
from app.crm.models import LeadTask
from app.crm.service import ACTIVE_PROJECT_STATUSES, OPEN_STATUSES, safe_cell
from app.crm.today import first_reply_times
from app.invoicing.models import AccountingDocument, DocumentKind, DocumentStatus
from app.models import Lead, LeadStatus, utcnow
from app.projects.models import CommercialProject
from app.quotations.models import Quotation
from app.quotations.service import effective_status

SOFIA = ZoneInfo("Europe/Sofia")
SYNTHETIC_SOURCE = "synthetic_seed"
RESERVED_DOMAINS = ("example.com", "example.net", "example.org")
RESERVED_ENDINGS = (".example", ".test", ".invalid", ".localhost")
COHORT_DAYS = 90
SOON_DAYS = 14
RENEWAL_DAYS = 30
QUOTATION_ROWS = 100


def is_demo():
    """SQL condition: a demonstration enquiry."""
    domain = func.lower(func.split_part(Lead.email, "@", 2))
    return or_(
        Lead.source == SYNTHETIC_SOURCE,
        domain.in_(RESERVED_DOMAINS),
        *(domain.like(f"%.{name}") for name in RESERVED_DOMAINS),
        *(domain.like(f"%{ending}") for ending in RESERVED_ENDINGS),
    )


def day_start(day: date) -> datetime:
    return datetime.combine(day, time.min, tzinfo=SOFIA)


def metric(
    key: str,
    basis: str,
    value: float | None,
    *,
    unit: str = "count",
    counted: int,
    of: int | None = None,
    source: bool = True,
) -> Metric:
    of = counted if of is None else of
    status = "no_source" if not source else "ok" if counted or unit == "count" else "empty"
    return Metric(
        key=key,
        basis=basis,  # type: ignore[arg-type]
        unit=unit,  # type: ignore[arg-type]
        value=value if status == "ok" else None,
        counted=counted,
        of=of,
        status=status,  # type: ignore[arg-type]
    )


def starting_sums(lead: Lead) -> tuple[int, int] | None:
    """Published starting prices of what the visitor configured: one-time and monthly. None when nothing was priced."""
    details = lead.service_details or {}
    if details.get("kind") == "quote_basket":
        totals = (details.get("basket") or {}).get("totals") or {}
        priced = totals.get("priced_lines", 0)
    elif details.get("kind") == "project_configurator":
        totals = (details.get("review") or {}).get("totals") or {}
        priced = 1 if totals.get("one_time_from") or totals.get("monthly_from") else 0
    else:
        return None
    return (int(totals.get("one_time_from") or 0), int(totals.get("monthly_from") or 0)) if priced else None


def _money(db: Session, start: datetime, end: datetime, settings: Settings) -> list[Metric]:
    """Invoiced: documents our issuer issued. Received: payments the payment provider confirmed, less refunds.

    Amounts are never converted: the sum is of the documents in euro, and `of` counts those in any currency."""
    sign = {DocumentKind.INVOICE.value: 1, DocumentKind.CREDIT_NOTE.value: -1}

    def documents(*conditions) -> tuple[list[tuple[str, int]], int]:
        found = db.execute(
            select(AccountingDocument.kind, AccountingDocument.amount_minor, AccountingDocument.currency).where(
                AccountingDocument.demo.is_(False), AccountingDocument.kind.in_(sign), *conditions
            )
        ).all()
        return [(row.kind, row.amount_minor) for row in found if row.currency.lower() == "eur"], len(found)

    invoiced, all_invoiced = documents(
        AccountingDocument.status == DocumentStatus.ISSUED.value,
        AccountingDocument.issued_at >= start,
        AccountingDocument.issued_at < end,
    )
    received, all_received = documents(
        # What each confirmed payment leaves: a purchase its payment, a subscription its invoice, a refund its charge.
        or_(
            AccountingDocument.stripe_payment_ref.is_not(None),
            AccountingDocument.stripe_invoice_id.is_not(None),
            AccountingDocument.stripe_refund_ref.is_not(None),
        ),
        AccountingDocument.created_at >= start,
        AccountingDocument.created_at < end,
    )

    def total(rows: list[tuple[str, int]]) -> float:
        return sum(abs(minor) * sign[kind] for kind, minor in rows) / 100

    live = settings.billing_provider == "stripe"
    return [
        metric(
            "invoiced",
            "period",
            total(invoiced),
            unit="eur",
            counted=len(invoiced),
            of=all_invoiced,
            source=bool(all_invoiced) or settings.invoicing_source not in ("none", "demo"),
        ),
        metric(
            "received",
            "period",
            total(received) if live else None,
            unit="eur",
            counted=len(received) if live else 0,
            of=all_received if live else 0,
            source=live,
        ),
    ]


def business(
    db: Session, settings: Settings, period_from: date, period_to: date, now: datetime | None = None
) -> BusinessOut:
    now = now or utcnow()
    today = now.astimezone(SOFIA).date()
    start, end = day_start(period_from), day_start(period_to + timedelta(days=1))
    real = not_(is_demo())
    in_period = and_(Lead.created_at >= start, Lead.created_at < end)
    is_open = Lead.status.in_(OPEN_STATUSES)

    def leads(*conditions) -> int:
        return db.scalar(select(func.count()).select_from(Lead).where(real, *conditions)) or 0

    open_leads = list(db.scalars(select(Lead).where(real, is_open)).all())
    sums = [value for value in map(starting_sums, open_leads) if value is not None]

    quotations = list(
        db.execute(
            select(Quotation, Lead)
            .join(Lead, Lead.id == Quotation.lead_id)
            .where(real)
            .order_by(Quotation.published_at.desc())
        ).all()
    )
    states = [(quotation, lead, effective_status(quotation, today)) for quotation, lead in quotations]
    waiting = [quotation for quotation, _, state in states if state == "published"]
    accepted = [quotation for quotation, _, state in states if state == "accepted"]
    accepted_in_period = [q for q in accepted if q.decided_at is not None and start <= q.decided_at < end]
    expiring = [q for q in waiting if q.valid_until is not None and q.valid_until <= today + timedelta(days=SOON_DAYS)]

    real_project = or_(CommercialProject.lead_id.is_(None), real)
    projects = list(
        db.scalars(
            select(CommercialProject).outerjoin(Lead, Lead.id == CommercialProject.lead_id).where(real_project)
        ).all()
    )
    active = [project for project in projects if project.status in ACTIVE_PROJECT_STATUSES]

    def tasks(*conditions) -> int:
        return (
            db.scalar(
                select(func.count())
                .select_from(LeadTask)
                .join(Lead, Lead.id == LeadTask.lead_id)
                .where(real, LeadTask.state == "open", *conditions)
            )
            or 0
        )

    billing_on = settings.billing_provider == "stripe"
    renewals = (
        db.scalar(
            select(func.count())
            .select_from(BillingSubscription)
            .where(
                BillingSubscription.status.in_(("active", "trialing", "past_due")),
                BillingSubscription.cancel_at_period_end.is_(False),
                BillingSubscription.current_period_end >= now,
                BillingSubscription.current_period_end < now + timedelta(days=RENEWAL_DAYS),
            )
        )
        or 0
        if billing_on
        else 0
    )

    overdue = tasks(LeadTask.due_on < today)
    due_soon = tasks(LeadTask.due_on >= today, LeadTask.due_on <= today + timedelta(days=SOON_DAYS))
    metrics = [
        metric("enquiries_new", "period", new := leads(in_period), counted=new),
        metric(
            "enquiries_unhandled", "now", unhandled := leads(Lead.status == LeadStatus.NEW.value), counted=unhandled
        ),
        *reply_metrics(db, start, end),
        metric("quotations_waiting", "now", len(waiting), counted=len(waiting)),
        metric("quotations_expiring", "now", len(expiring), counted=len(expiring), of=len(waiting)),
        metric("tasks_overdue", "now", overdue, counted=overdue),
        metric("tasks_due_soon", "now", due_soon, counted=due_soon),
        metric("projects_active", "now", len(active), counted=len(active)),
        metric("renewals_soon", "now", renewals, counted=renewals, source=billing_on),
        metric(
            "potential_one_time",
            "now",
            sum(value[0] for value in sums),
            unit="eur",
            counted=len(sums),
            of=len(open_leads),
        ),
        metric(
            "potential_monthly",
            "now",
            sum(value[1] for value in sums),
            unit="eur",
            counted=len(sums),
            of=len(open_leads),
        ),
        metric("quotations_accepted", "period", len(accepted_in_period), counted=len(accepted_in_period)),
        # A quotation holds its price as approved text, not as a number: there is nothing to add up.
        metric("accepted_value", "period", None, unit="eur", counted=0, of=len(accepted_in_period), source=False),
        *_money(db, start, end, settings),
    ]

    with_project = {project.quotation_id for project in projects if project.quotation_id is not None}
    gaps = [
        Gap(key="enquiry_without_owner", count=sum(lead.owner_id is None for lead in open_leads)),
        Gap(key="enquiry_without_company", count=sum(not lead.company for lead in open_leads)),
        Gap(key="quotation_without_date", count=sum(quotation.valid_until is None for quotation in waiting)),
        Gap(key="accepted_without_project", count=sum(quotation.id not in with_project for quotation in accepted)),
        Gap(key="project_without_contract", count=sum(not project.contract_reference for project in active)),
    ]
    return BusinessOut(
        period_from=period_from,
        period_to=period_to,
        timezone=SOFIA.key,
        generated_at=now,
        excluded_demo=db.scalar(select(func.count()).select_from(Lead).where(is_demo())) or 0,
        metrics=metrics,
        cohort=cohort(db, start, end, now),
        quotations=[
            QuotationRow(
                lead_reference=lead.reference,
                proposal_id=str(quotation.proposal_id),
                version=quotation.version_number,
                status=state,  # type: ignore[arg-type]
                published_at=quotation.published_at,
                valid_until=quotation.valid_until,
                decided_at=quotation.decided_at,
            )
            for quotation, lead, state in states[:QUOTATION_ROWS]
        ],
        gaps=gaps,
    )


def cohort(db: Session, start: datetime, end: datetime, now: datetime) -> Cohort:
    """The same enquiries at both ends: received in the period, and of them accepted within the window. A share of two
    counters that do not follow the same records would mean nothing, so none is ever computed."""
    window = timedelta(days=COHORT_DAYS)
    received = list(
        db.execute(
            select(Lead.id, Lead.created_at).where(not_(is_demo()), Lead.created_at >= start, Lead.created_at < end)
        ).all()
    )
    first_accepted = dict(
        db.execute(
            select(Quotation.lead_id, func.min(Quotation.decided_at))
            .where(Quotation.status == "accepted", Quotation.lead_id.in_([row.id for row in received]))
            .group_by(Quotation.lead_id)
        ).all()
    )
    accepted = sum(
        1 for row in received if row.id in first_accepted and first_accepted[row.id] <= row.created_at + window
    )
    mature = end + window <= now
    return Cohort(
        window_days=COHORT_DAYS,
        enquiries=len(received),
        accepted=accepted,
        mature=mature,
        share=round(accepted / len(received), 4) if mature and received else None,
    )


def reply_metrics(db: Session, start: datetime, end: datetime) -> list[Metric]:
    """Only replies a person recorded count; an enquiry without a record says nothing about how fast it was answered."""
    times = first_reply_times(db, start, end, not_(is_demo()))
    minutes = times.working_minutes
    missing = times.waiting + times.not_recorded
    return [
        metric(
            "reply_time",
            "period",
            median(minutes) if minutes else None,
            unit="minutes",
            counted=len(minutes),
            of=times.enquiries,
        ),
        metric("reply_missing", "period", missing, counted=missing, of=times.enquiries),
    ]


CSV_COLUMNS = ("section", "key", "basis", "unit", "value", "counted", "of", "status")


def rows(data: BusinessOut) -> Iterable[tuple[object, ...]]:
    yield (
        "period",
        f"{data.period_from.isoformat()} / {data.period_to.isoformat()}",
        "",
        data.timezone,
        "",
        "",
        "",
        "",
    )
    for item in data.metrics:
        value = "" if item.value is None else f"{item.value:.2f}" if item.unit == "eur" else f"{item.value:g}"
        yield ("metric", item.key, item.basis, item.unit, value, item.counted, item.of, item.status)
    share = "" if data.cohort.share is None else data.cohort.share
    yield (
        "cohort",
        f"accepted_within_{data.cohort.window_days}_days",
        "period",
        "share",
        share,
        data.cohort.accepted,
        data.cohort.enquiries,
        "ok" if data.cohort.mature else "incomplete",
    )
    for gap in data.gaps:
        yield ("gap", gap.key, "now", "count", gap.count, "", "", "")
    for row in data.quotations:
        yield ("quotation", row.lead_reference, "", "version", row.version, "", "", row.status)


def export_csv(data: BusinessOut) -> str:
    buffer = io.StringIO()
    writer = csv.writer(buffer, lineterminator="\n")
    writer.writerow(CSV_COLUMNS)
    for row in rows(data):
        writer.writerow([safe_cell(value) for value in row])
    return buffer.getvalue()
