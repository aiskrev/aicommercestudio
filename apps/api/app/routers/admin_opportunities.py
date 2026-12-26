"""Opportunity workflow for staff (docs/OPPORTUNITY_WORKFLOW.md). Every route depends on `require_admin`."""

from __future__ import annotations

import logging
import uuid
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Response, status

from app import audit
from app.config import get_settings
from app.deps import Admin, DbSession
from app.errors import ApiError
from app.models import Lead
from app.opportunities import documents, service
from app.opportunities.models import LeadProposal
from app.opportunities.schemas import (
    OpportunityOut,
    OpportunityUpdate,
    ProposalCreate,
    ProposalDiff,
    ProposalOut,
    ProposalRevise,
    ProposalTransition,
    VersionCreate,
    VersionOut,
)
from app.readiness.report import ReportUnavailable
from app.reports.document import ReportTooLarge
from app.reports.pdf import render_pdf
from app.services import leads

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/admin/leads/{lead_id}", tags=["admin-opportunities"])

CONFLICT = {409: {"description": "`expected_revision` is stale, or the transition is not allowed"}}


def require_documents() -> None:
    if not get_settings().proposal_documents_enabled:
        raise ApiError(status.HTTP_404_NOT_FOUND, "Not found.", "not_found")


def _no_store(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"


def _lead(db: DbSession, lead_id: uuid.UUID, *, for_update: bool = False) -> Lead:
    lead = leads.get_lead(db, lead_id, for_update=for_update)
    if lead is None:
        raise ApiError(status.HTTP_404_NOT_FOUND, "Запитването не е намерено.", "lead_not_found")
    return lead


def _proposal(db: DbSession, lead: Lead, proposal_id: uuid.UUID, *, for_update: bool = False) -> LeadProposal:
    proposal = service.get_proposal(db, lead, proposal_id, for_update=for_update)
    if proposal is None:
        raise ApiError(status.HTTP_404_NOT_FOUND, "Proposal not found.", "proposal_not_found")
    return proposal


def _raise(exc: service.WorkflowError) -> ApiError:
    return ApiError(exc.status, exc.message, exc.code)


@router.get("/opportunity", response_model=OpportunityOut)
def get_opportunity(lead_id: uuid.UUID, ctx: Admin, db: DbSession, response: Response) -> OpportunityOut:
    """The opportunity record with the lead's source and linked assessments (defaults when none yet)."""
    _no_store(response)
    return service.opportunity_out(db, _lead(db, lead_id))


@router.put("/opportunity", response_model=OpportunityOut, responses=CONFLICT)
def save_opportunity(lead_id: uuid.UUID, payload: OpportunityUpdate, ctx: Admin, db: DbSession) -> OpportunityOut:
    lead = _lead(db, lead_id, for_update=True)
    try:
        return service.save_opportunity(db, lead, payload, ctx.user, ctx.ip_hash)
    except service.WorkflowError as exc:
        raise _raise(exc) from exc


@router.get("/proposals", response_model=list[ProposalOut])
def list_proposals(lead_id: uuid.UUID, ctx: Admin, db: DbSession, response: Response) -> list[ProposalOut]:
    _no_store(response)
    return [service.proposal_out(p) for p in service.list_proposals(db, _lead(db, lead_id))]


@router.post("/proposals", response_model=ProposalOut, status_code=status.HTTP_201_CREATED)
def create_proposal(lead_id: uuid.UUID, payload: ProposalCreate, ctx: Admin, db: DbSession) -> ProposalOut:
    """Create a proposal or SOW draft: blank, with content, or a generated first draft (`generate`)."""
    lead = _lead(db, lead_id)
    try:
        return service.proposal_out(service.create_proposal(db, lead, payload, ctx.user, ctx.ip_hash))
    except service.WorkflowError as exc:
        raise _raise(exc) from exc


@router.get("/proposals/{proposal_id}", response_model=ProposalOut)
def get_proposal(
    lead_id: uuid.UUID, proposal_id: uuid.UUID, ctx: Admin, db: DbSession, response: Response
) -> ProposalOut:
    _no_store(response)
    return service.proposal_out(_proposal(db, _lead(db, lead_id), proposal_id))


@router.get("/proposals/{proposal_id}/versions/{number}", response_model=VersionOut)
def get_version(
    lead_id: uuid.UUID, proposal_id: uuid.UUID, number: int, ctx: Admin, db: DbSession, response: Response
) -> VersionOut:
    _no_store(response)
    version = service.version_out(_proposal(db, _lead(db, lead_id), proposal_id), number)
    if version is None:
        raise ApiError(status.HTTP_404_NOT_FOUND, "Version not found.", "version_not_found")
    return version


@router.post("/proposals/{proposal_id}/versions", response_model=ProposalOut, responses=CONFLICT)
def add_version(
    lead_id: uuid.UUID, proposal_id: uuid.UUID, payload: VersionCreate, ctx: Admin, db: DbSession
) -> ProposalOut:
    lead = _lead(db, lead_id)
    proposal = _proposal(db, lead, proposal_id, for_update=True)
    try:
        return service.proposal_out(service.add_version(db, lead, proposal, payload, ctx.user, ctx.ip_hash))
    except service.WorkflowError as exc:
        raise _raise(exc) from exc


@router.post("/proposals/{proposal_id}/transition", response_model=ProposalOut, responses=CONFLICT)
def transition(
    lead_id: uuid.UUID, proposal_id: uuid.UUID, payload: ProposalTransition, ctx: Admin, db: DbSession
) -> ProposalOut:
    """submit · approve · reject · reopen · withdraw. Approval is a recorded human decision; nothing is sent."""
    lead = _lead(db, lead_id)
    proposal = _proposal(db, lead, proposal_id, for_update=True)
    try:
        return service.proposal_out(service.transition(db, lead, proposal, payload, ctx.user, ctx.ip_hash))
    except service.WorkflowError as exc:
        raise _raise(exc) from exc


@router.get(
    "/proposals/{proposal_id}/diff",
    response_model=ProposalDiff,
    summary="What changed between two versions: price, dates, scope and staff notes apart",
)
def compare_versions(
    lead_id: uuid.UUID,
    proposal_id: uuid.UUID,
    ctx: Admin,
    db: DbSession,
    response: Response,
    start: Annotated[int, Query(alias="from", ge=1)],
    end: Annotated[int, Query(alias="to", ge=1)],
) -> ProposalDiff:
    _no_store(response)
    found = service.diff(db, _proposal(db, _lead(db, lead_id), proposal_id), start, end)
    if found is None:
        raise ApiError(status.HTTP_404_NOT_FOUND, "Version not found.", "version_not_found")
    return found


@router.post(
    "/proposals/{proposal_id}/revise",
    response_model=ProposalOut,
    status_code=status.HTTP_201_CREATED,
    responses=CONFLICT,
    dependencies=[Depends(require_documents)],
    summary="Start a new version of an approved proposal; the approved one stays as it is",
)
def revise_proposal(
    lead_id: uuid.UUID, proposal_id: uuid.UUID, payload: ProposalRevise, ctx: Admin, db: DbSession
) -> ProposalOut:
    lead = _lead(db, lead_id, for_update=True)
    proposal = _proposal(db, lead, proposal_id, for_update=True)
    try:
        return service.proposal_out(service.revise(db, lead, proposal, payload, ctx.user, ctx.ip_hash))
    except service.WorkflowError as exc:
        raise _raise(exc) from exc


@router.get(
    "/proposals/{proposal_id}/document",
    response_class=Response,
    responses={200: {"content": {"application/pdf": {}}}, 422: {"description": "Too long for one document"}},
    dependencies=[Depends(require_documents)],
    summary="PDF of a version, for the client (no staff notes) or for the team",
)
def download_document(
    lead_id: uuid.UUID,
    proposal_id: uuid.UUID,
    ctx: Admin,
    db: DbSession,
    version: Annotated[int | None, Query(ge=1)] = None,
    audience: Literal["client", "internal"] = "client",
    locale: Literal["bg", "en"] | None = None,
) -> Response:
    lead = _lead(db, lead_id)
    proposal = _proposal(db, lead, proposal_id)
    number = version or proposal.approved_version or proposal.current_version
    row = next((v for v in proposal.versions if v.number == number), None)
    if row is None:
        raise ApiError(status.HTTP_404_NOT_FOUND, "Version not found.", "version_not_found")
    document = documents.build(proposal, row, lead, locale=locale or lead.locale, audience=audience)
    pdf = render(document, lead.reference)
    audit.record(
        db,
        "proposal.document_downloaded",
        actor=ctx.user,
        entity_type="lead",
        entity_id=str(lead.id),
        details={"proposal": str(proposal.id), "version": number, "audience": audience},
        ip_hash=ctx.ip_hash,
    )
    db.commit()
    return pdf_response(pdf, f"{proposal.kind}-{lead.reference}-v{number}-{audience}.pdf")


def render(document, reference: str) -> bytes:
    try:
        return render_pdf(document)
    except ReportTooLarge as exc:
        raise ApiError(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "The text is too long for one document. Shorten it or split the work.",
            "document_too_large",
        ) from exc
    except ReportUnavailable as exc:
        logger.warning("proposal_document_failed", extra={"lead": reference, "error": type(exc).__name__})
        raise ApiError(
            status.HTTP_503_SERVICE_UNAVAILABLE, "The document cannot be created now.", "report_unavailable"
        ) from exc


def pdf_response(pdf: bytes, filename: str) -> Response:
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )
