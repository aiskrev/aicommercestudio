"""Monthly value reports: preparing, regenerating, approving and correcting (docs/VALUE_REPORT.md).

* One draft and one approved version per organisation and month, kept by partial unique indexes: a second click or two
  people at once end with one draft.
* Preparing again reads the records again. The same facts give the same fingerprint and change nothing.
* Approving compares the draft with the records as they are now: something recorded after the draft was prepared (late
  data) refuses the approval until the draft is regenerated, so nobody approves numbers that are already old. A month
  that has not ended cannot be approved.
* An approved version stays as it is. A correction names its reason, becomes the next version and, once approved, marks
  the earlier one as superseded; the client can still read both.
* Once the retention rule reaches into the month, a correction keeps the run numbers of the approved version and adds
  only the runs recorded after it: counting what is left would replace approved numbers with smaller ones.
"""

from __future__ import annotations

import uuid
from collections import defaultdict
from collections.abc import Sequence
from datetime import datetime, timedelta
from decimal import Decimal
from typing import Annotated, Any, Literal

from fastapi import status
from pydantic import AfterValidator, BaseModel, Field
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import audit
from app.errors import ApiError
from app.models import utcnow
from app.ops import observability
from app.ops import value_report as vr
from app.ops.models import (
    OpsChange,
    OpsIncident,
    OpsRateCard,
    OpsRun,
    OpsValueReport,
    RecordSource,
    ReportStatus,
    RunStatus,
)
from app.ops.tenancy import OpsContext, audit_details, module_enabled, not_found, scoped
from app.ops.workflows import sanitize
from app.schemas import StrictModel

Period = Annotated[str, Field(pattern=vr.PERIOD.pattern)]


class ReportCreate(StrictModel):
    period: Period
    inputs: vr.ReportInputs = Field(default_factory=vr.ReportInputs)


class ReportUpdate(StrictModel):
    expected_version: int = Field(ge=1)
    inputs: vr.ReportInputs


class ReportStep(StrictModel):
    expected_version: int = Field(ge=1)


class CorrectionIn(StrictModel):
    # Shown to the client next to the corrected report.
    reason: Annotated[str, Field(min_length=5, max_length=500), AfterValidator(sanitize)]


class ReportSummary(BaseModel):
    id: uuid.UUID
    period: str
    version: int
    status: Literal["draft", "approved", "superseded"]
    complete: bool
    synthetic: bool
    generated_at: datetime
    approved_at: datetime | None
    superseded_at: datetime | None
    correction_reason: str | None
    lock_version: int
    # Records about this month that were added or changed after the numbers were read.
    late_records: int


class ReportOut(ReportSummary):
    inputs: vr.ReportInputs
    payload: vr.Payload
    prepared_by: str | None
    approved_by: str | None


class ClientReportSummary(BaseModel):
    """What the client may know about a version: no staff names, no drafts and no inputs."""

    period: str
    version: int
    status: Literal["approved", "superseded"]
    synthetic: bool
    approved_at: datetime
    superseded_at: datetime | None
    correction_reason: str | None


class ClientReport(ClientReportSummary):
    payload: vr.Payload


def _error(status_code: int, message: str, code: str) -> ApiError:
    return ApiError(status_code, message, code)


def _stale() -> ApiError:
    return _error(status.HTTP_409_CONFLICT, "The report was changed by someone else. Reload it.", "ops_stale")


# --------------------------------------------------------------------------- facts


def _touches(month: vr.Month) -> Any:
    """Incidents this month's numbers rest on: found or resolved in it, or open when it ended."""
    return (
        OpsIncident.detected_at < month.end,
        or_(OpsIncident.resolved_at.is_(None), OpsIncident.resolved_at >= month.start),
    )


def _run_facts(rows: Sequence[OpsRun], rates: dict[tuple[str, str], list[OpsRateCard]]) -> vr.RunFacts:
    cost: dict[str, Decimal] = defaultdict(lambda: Decimal(0))
    unpriced = 0
    for run in rows:
        priced = observability.run_cost(run, rates)
        if priced is None:
            unpriced += 1
        else:
            cost[priced[0]] += priced[1]
    return vr.RunFacts(
        total=len(rows),
        succeeded=sum(1 for run in rows if run.status == RunStatus.SUCCEEDED),
        cost=dict(cost),
        unpriced=unpriced,
        newest=max((run.started_at for run in rows), default=None),
    )


def collect(db: Session, ctx: OpsContext, month: vr.Month, now: datetime) -> vr.Facts:
    incidents = None
    if module_enabled("incidents"):
        incidents = [
            vr.IncidentFact(
                number=i.number,
                title=i.title,
                severity=i.severity,
                detected_at=i.detected_at,
                resolved_at=i.resolved_at,
                updated_at=i.updated_at,
            )
            for i in db.scalars(scoped(ctx, OpsIncident).where(*_touches(month)).order_by(OpsIncident.number))
        ]
    changes = None
    if module_enabled("changes"):
        released = scoped(ctx, OpsChange).with_only_columns(OpsChange.released_at)
        changes = list(
            db.scalars(released.where(OpsChange.released_at >= month.start, OpsChange.released_at < month.end))
        )
    runs = None
    kept_from = None
    synthetic = ctx.organization.is_demo
    if module_enabled("observability"):
        rows = list(
            db.scalars(scoped(ctx, OpsRun).where(OpsRun.started_at >= month.start, OpsRun.started_at < month.end))
        )
        kept_from = now - timedelta(days=observability.retention(db, ctx).runs_days)
        approved = _of_period(db, ctx, month.period, ReportStatus.APPROVED) if kept_from > month.start else None
        reported = vr.reported_runs(vr.Payload.model_validate(approved.payload)) if approved else None
        if approved and reported:
            # A run older than the retention is not added: it may be a counted one, deleted and imported again.
            rows = [run for run in rows if run.created_at > approved.generated_at and run.started_at >= kept_from]
            synthetic = synthetic or approved.payload["synthetic"]
        runs = _run_facts(rows, observability._rate_index(db, ctx))
        if reported:
            runs, kept_from = reported[0].plus(runs), reported[1]
        synthetic = synthetic or any(run.source == RecordSource.SYNTHETIC for run in rows)
    return vr.Facts(
        incidents=incidents, changes_released=changes, runs=runs, runs_kept_from=kept_from, synthetic=synthetic
    )


def _build(db: Session, ctx: OpsContext, month: vr.Month, inputs: vr.ReportInputs, now: datetime) -> vr.Payload:
    facts = collect(db, ctx, month, now)
    wrong = vr.outside(inputs, month)
    if wrong is not None:
        raise _error(
            status.HTTP_422_UNPROCESSABLE_CONTENT, f"“{wrong}” does not belong to this month.", "ops_report_outside"
        )
    if vr.too_many_reviews(month, inputs, facts):
        raise _error(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "More results were reviewed than there are recorded runs.",
            "ops_report_reviews",
        )
    return vr.build(month, inputs, facts, now)


def late_records(db: Session, ctx: OpsContext, report: OpsValueReport) -> int:
    """How many records about the month arrived or changed after its numbers were read."""
    month, since = vr.month_of(report.period), report.generated_at
    count = 0
    if module_enabled("incidents"):
        query = scoped(ctx, OpsIncident).where(*_touches(month), OpsIncident.updated_at > since)
        count += db.scalar(select(func.count()).select_from(query.subquery())) or 0
    if module_enabled("observability"):
        query = scoped(ctx, OpsRun).where(
            OpsRun.started_at >= month.start, OpsRun.started_at < month.end, OpsRun.created_at > since
        )
        count += db.scalar(select(func.count()).select_from(query.subquery())) or 0
    if module_enabled("changes"):
        query = scoped(ctx, OpsChange).where(
            OpsChange.released_at >= month.start, OpsChange.released_at < month.end, OpsChange.updated_at > since
        )
        count += db.scalar(select(func.count()).select_from(query.subquery())) or 0
    return count


# --------------------------------------------------------------------------- views


def _summary(db: Session, ctx: OpsContext, report: OpsValueReport) -> dict[str, Any]:
    payload = report.payload
    return {
        "id": report.id,
        "period": report.period,
        "version": report.version,
        "status": report.status,
        "complete": payload["complete"],
        "synthetic": payload["synthetic"],
        "generated_at": report.generated_at,
        "approved_at": report.approved_at,
        "superseded_at": report.superseded_at,
        "correction_reason": report.correction_reason,
        "lock_version": report.lock_version,
        "late_records": 0 if report.status == ReportStatus.SUPERSEDED else late_records(db, ctx, report),
    }


def list_reports(db: Session, ctx: OpsContext) -> list[ReportSummary]:
    rows = db.scalars(
        scoped(ctx, OpsValueReport).order_by(OpsValueReport.period.desc(), OpsValueReport.version.desc()).limit(200)
    )
    return [ReportSummary(**_summary(db, ctx, row)) for row in rows]


def _name(db: Session, user_id: uuid.UUID | None) -> str | None:
    from app.models import AdminUser

    user = db.get(AdminUser, user_id) if user_id else None
    return user.full_name if user else None


def to_out(db: Session, ctx: OpsContext, report: OpsValueReport) -> ReportOut:
    return ReportOut(
        **_summary(db, ctx, report),
        inputs=vr.ReportInputs.model_validate(report.inputs),
        payload=vr.Payload.model_validate(report.payload),
        prepared_by=_name(db, report.generated_by),
        approved_by=_name(db, report.approved_by),
    )


# --------------------------------------------------------------------------- writes


def _audit(db: Session, ctx: OpsContext, action: str, report: OpsValueReport, **extra: Any) -> None:
    audit.record(
        db,
        action,
        actor=ctx.admin.user,
        entity_type="ops_value_report",
        entity_id=str(report.id),
        details=audit_details(ctx, period=report.period, version=report.version, **extra),
        ip_hash=ctx.admin.ip_hash,
    )


def locked(db: Session, ctx: OpsContext, report_id: uuid.UUID, expected_version: int | None = None) -> OpsValueReport:
    report = db.scalar(scoped(ctx, OpsValueReport).where(OpsValueReport.id == report_id).with_for_update())
    if report is None:
        raise not_found()
    if expected_version is not None and report.lock_version != expected_version:
        raise _stale()
    return report


def _require_draft(report: OpsValueReport) -> None:
    if report.status != ReportStatus.DRAFT:
        raise _error(
            status.HTTP_409_CONFLICT,
            "An approved report does not change. Start a correction instead.",
            "ops_report_locked",
        )


def _apply(
    ctx: OpsContext, report: OpsValueReport, inputs: vr.ReportInputs, payload: vr.Payload, now: datetime
) -> None:
    report.inputs = inputs.model_dump(mode="json")
    report.payload = payload.model_dump(mode="json")
    report.fingerprint = vr.fingerprint(payload)
    report.generated_at = now
    report.generated_by = ctx.admin.user.id


def _of_period(db: Session, ctx: OpsContext, period: str, state: ReportStatus) -> OpsValueReport | None:
    return db.scalar(scoped(ctx, OpsValueReport).where(OpsValueReport.period == period, OpsValueReport.status == state))


def create(
    db: Session, ctx: OpsContext, body: ReportCreate, now: datetime | None = None
) -> tuple[OpsValueReport, bool]:
    """The month's draft. Asking again returns the one that exists; an approved month needs a correction."""
    now = now or utcnow()
    month = vr.month_of(body.period)
    if month.start > now:
        raise _error(status.HTTP_422_UNPROCESSABLE_CONTENT, "The month has not started.", "ops_report_future")
    draft = _of_period(db, ctx, body.period, ReportStatus.DRAFT)
    if draft is not None:
        return draft, False
    if _of_period(db, ctx, body.period, ReportStatus.APPROVED) is not None:
        raise _error(
            status.HTTP_409_CONFLICT,
            "This month has an approved report. Start a correction instead.",
            "ops_report_approved",
        )
    report = OpsValueReport(organization_id=ctx.organization_id, period=body.period)
    _apply(ctx, report, body.inputs, _build(db, ctx, month, body.inputs, now), now)
    return _insert(db, ctx, report, "ops.report_prepared")


def _insert(db: Session, ctx: OpsContext, report: OpsValueReport, action: str) -> tuple[OpsValueReport, bool]:
    period = report.period
    try:
        with db.begin_nested():
            db.add(report)
            db.flush()
    except IntegrityError:
        # Someone prepared the same month at the same moment: theirs is the draft.
        existing = _of_period(db, ctx, period, ReportStatus.DRAFT)
        if existing is None:
            raise _error(status.HTTP_409_CONFLICT, "The report already exists.", "ops_conflict") from None
        return existing, False
    _audit(db, ctx, action, report)
    db.commit()
    return report, True


def update(
    db: Session,
    ctx: OpsContext,
    report: OpsValueReport,
    inputs: vr.ReportInputs | None = None,
    now: datetime | None = None,
) -> bool:
    """New staff inputs, or the same ones over fresh records. Returns False when nothing changed."""
    _require_draft(report)
    now = now or utcnow()
    inputs = inputs or vr.ReportInputs.model_validate(report.inputs)
    payload = _build(db, ctx, vr.month_of(report.period), inputs, now)
    same = vr.fingerprint(payload) == report.fingerprint and inputs.model_dump(mode="json") == report.inputs
    # The records were read again, so the draft is up to date with them even when no number moved.
    _apply(ctx, report, inputs, payload, now)
    if not same:
        report.lock_version += 1
        _audit(db, ctx, "ops.report_updated", report)
    db.commit()
    return not same


def approve(db: Session, ctx: OpsContext, report: OpsValueReport, now: datetime | None = None) -> bool:
    if report.status == ReportStatus.APPROVED:
        return False
    _require_draft(report)
    now = now or utcnow()
    month = vr.month_of(report.period)
    if not month.finished(now):
        raise _error(status.HTTP_409_CONFLICT, "The month has not ended yet.", "ops_report_month_open")
    fresh = _build(db, ctx, month, vr.ReportInputs.model_validate(report.inputs), now)
    if vr.fingerprint(fresh) != report.fingerprint:
        raise _error(
            status.HTTP_409_CONFLICT,
            "The records changed after the report was prepared. Prepare it again and check the numbers.",
            "ops_report_outdated",
        )
    previous = _of_period(db, ctx, report.period, ReportStatus.APPROVED)
    if previous is not None:
        previous.status, previous.superseded_at = ReportStatus.SUPERSEDED, now
        previous.lock_version += 1
        db.flush()  # the month has one approved version at a time
    report.status, report.approved_at, report.approved_by = ReportStatus.APPROVED, now, ctx.admin.user.id
    report.lock_version += 1
    _audit(db, ctx, "ops.report_approved", report, supersedes=previous.version if previous else None)
    db.commit()
    return True


def correct(
    db: Session, ctx: OpsContext, report: OpsValueReport, body: CorrectionIn, now: datetime | None = None
) -> tuple[OpsValueReport, bool]:
    """A new draft over the same inputs and today's records. The approved version stays visible until it is replaced."""
    if report.status != ReportStatus.APPROVED:
        raise _error(status.HTTP_409_CONFLICT, "Only the approved report can be corrected.", "ops_report_locked")
    draft = _of_period(db, ctx, report.period, ReportStatus.DRAFT)
    if draft is not None:
        return draft, False
    now = now or utcnow()
    inputs = vr.ReportInputs.model_validate(report.inputs)
    correction = OpsValueReport(
        organization_id=ctx.organization_id,
        period=report.period,
        version=report.version + 1,
        correction_reason=body.reason,
    )
    _apply(ctx, correction, inputs, _build(db, ctx, vr.month_of(report.period), inputs, now), now)
    return _insert(db, ctx, correction, "ops.report_correction")


# --------------------------------------------------------------------------- the client's side

_VISIBLE = (ReportStatus.APPROVED, ReportStatus.SUPERSEDED)


def _client_values(report: OpsValueReport) -> dict[str, Any]:
    return {
        "period": report.period,
        "version": report.version,
        "status": report.status,
        "synthetic": report.payload["synthetic"],
        "approved_at": report.approved_at,
        "superseded_at": report.superseded_at,
        "correction_reason": report.correction_reason,
    }


def client_reports(db: Session, organization_id: uuid.UUID) -> list[ClientReportSummary]:
    rows = db.scalars(
        select(OpsValueReport)
        .where(OpsValueReport.organization_id == organization_id, OpsValueReport.status.in_(_VISIBLE))
        .order_by(OpsValueReport.period.desc(), OpsValueReport.version.desc())
        .limit(200)
    )
    return [ClientReportSummary(**_client_values(row)) for row in rows]


def client_report(db: Session, organization_id: uuid.UUID, period: str, version: int) -> ClientReport | None:
    row = db.scalar(
        select(OpsValueReport).where(
            OpsValueReport.organization_id == organization_id,
            OpsValueReport.period == period,
            OpsValueReport.version == version,
            OpsValueReport.status.in_(_VISIBLE),
        )
    )
    if row is None:
        return None
    return ClientReport(**_client_values(row), payload=vr.Payload.model_validate(row.payload))
