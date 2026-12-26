"""Monthly value reports for staff (docs/VALUE_REPORT.md). The module `reports` is off until OPS_MODULES names it.

Organisation-scoped like the rest of the platform: every route declares its permission through `require`, which also
binds the request to the organisation under row-level security. Operators prepare, reviewers approve.
"""

from __future__ import annotations

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Response, status

from app.deps import DbSession
from app.ops import reports
from app.ops.models import OpsValueReport
from app.ops.rbac import Permission
from app.ops.tenancy import OpsContext, get_scoped, require


def _no_store(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"


router = APIRouter(
    prefix="/api/ops/organizations/{organization_id}/reports", tags=["ops-reports"], dependencies=[Depends(_no_store)]
)
Read = Annotated[OpsContext, Depends(require(Permission.REPORTS_READ, "reports"))]
Write = Annotated[OpsContext, Depends(require(Permission.REPORTS_WRITE, "reports"))]
Approve = Annotated[OpsContext, Depends(require(Permission.REPORTS_APPROVE, "reports"))]


@router.get("", response_model=list[reports.ReportSummary], summary="The organisation's reports, newest month first")
def list_reports(ctx: Read, db: DbSession) -> list[reports.ReportSummary]:
    return reports.list_reports(db, ctx)


@router.post(
    "",
    response_model=reports.ReportOut,
    status_code=status.HTTP_201_CREATED,
    summary="Prepare the draft of a month (asking again returns the same draft)",
)
def create_report(body: reports.ReportCreate, ctx: Write, db: DbSession, response: Response) -> reports.ReportOut:
    report, created = reports.create(db, ctx, body)
    if not created:
        response.status_code = status.HTTP_200_OK
    return reports.to_out(db, ctx, report)


@router.get("/{report_id}", response_model=reports.ReportOut, summary="One version with its numbers and inputs")
def get_report(report_id: uuid.UUID, ctx: Read, db: DbSession) -> reports.ReportOut:
    return reports.to_out(db, ctx, get_scoped(db, ctx, OpsValueReport, report_id))


@router.put("/{report_id}", response_model=reports.ReportOut, summary="Save the staff inputs of a draft")
def update_report(report_id: uuid.UUID, body: reports.ReportUpdate, ctx: Write, db: DbSession) -> reports.ReportOut:
    report = reports.locked(db, ctx, report_id, body.expected_version)
    reports.update(db, ctx, report, body.inputs)
    return reports.to_out(db, ctx, report)


@router.post("/{report_id}/regenerate", response_model=reports.ReportOut, summary="Read the records again for a draft")
def regenerate_report(report_id: uuid.UUID, body: reports.ReportStep, ctx: Write, db: DbSession) -> reports.ReportOut:
    report = reports.locked(db, ctx, report_id, body.expected_version)
    reports.update(db, ctx, report)
    return reports.to_out(db, ctx, report)


@router.post(
    "/{report_id}/approve",
    response_model=reports.ReportOut,
    summary="Approve a finished month's draft: the client can read it from now on",
)
def approve_report(report_id: uuid.UUID, body: reports.ReportStep, ctx: Approve, db: DbSession) -> reports.ReportOut:
    report = reports.locked(db, ctx, report_id, body.expected_version)
    reports.approve(db, ctx, report)
    return reports.to_out(db, ctx, report)


@router.post(
    "/{report_id}/correction",
    response_model=reports.ReportOut,
    status_code=status.HTTP_201_CREATED,
    summary="Start a corrected version of an approved report (the client reads the reason)",
)
def correct_report(
    report_id: uuid.UUID, body: reports.CorrectionIn, ctx: Write, db: DbSession, response: Response
) -> reports.ReportOut:
    report, created = reports.correct(db, ctx, reports.locked(db, ctx, report_id), body)
    if not created:
        response.status_code = status.HTTP_200_OK
    return reports.to_out(db, ctx, report)
