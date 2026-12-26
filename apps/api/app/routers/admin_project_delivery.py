"""Results per criterion, scope changes and the handover list, for staff (docs/COMMERCIAL_PROJECTS.md).

Part of commercial projects: every route needs the `admin` role and is off with `COMMERCIAL_PROJECTS_ENABLED`; the
scope changes also need `PROJECT_CHANGES_ENABLED`. Every write takes the project's row lock first.
"""

from __future__ import annotations

import uuid
from collections.abc import Callable

from fastapi import APIRouter, Depends, Request, Response, status

from app.deps import Admin, DbSession, client_ip_hash
from app.projects import delivery, service
from app.projects.delivery_schemas import ChangeIn, ChangeStep, ChangeUpdate, HandoverIn, HandoverPublication, ResultsIn
from app.projects.models import CommercialProject
from app.projects.schemas import StaffProjectOut
from app.routers.admin_projects import CONFLICT, _enabled, _no_store, _project, _raise
from app.routers.project_delivery import _changes_enabled

router = APIRouter(
    prefix="/api/admin/projects/{project_id}",
    tags=["admin-projects"],
    dependencies=[Depends(_enabled), Depends(_no_store)],
)


def _write(db: DbSession, project_id: uuid.UUID, work: Callable[[CommercialProject], object]) -> StaffProjectOut:
    project = _project(db, project_id, lock=True)
    try:
        work(project)
    except service.ProjectError as exc:
        db.rollback()
        raise _raise(exc) from exc
    return service.staff_detail(db, project)


@router.put(
    "/results",
    response_model=StaffProjectOut,
    responses=CONFLICT,
    summary="Link results (documents and stages) to the acceptance criteria they answer",
)
def set_results(
    project_id: uuid.UUID, payload: ResultsIn, request: Request, ctx: Admin, db: DbSession
) -> StaffProjectOut:
    return _write(
        db, project_id, lambda project: delivery.set_results(db, project, payload, ctx.user, client_ip_hash(request))
    )


@router.put(
    "/handover",
    response_model=StaffProjectOut,
    responses=CONFLICT,
    summary="Save the handover list (states and notes; text that looks like a credential is refused)",
)
def set_handover(
    project_id: uuid.UUID, payload: HandoverIn, request: Request, ctx: Admin, db: DbSession
) -> StaffProjectOut:
    return _write(
        db, project_id, lambda project: delivery.set_handover(db, project, payload, ctx.user, client_ip_hash(request))
    )


@router.post(
    "/handover/publication",
    response_model=StaffProjectOut,
    responses=CONFLICT,
    summary="Show the handover list to the customer, or hide it again",
)
def publish_handover(
    project_id: uuid.UUID, payload: HandoverPublication, request: Request, ctx: Admin, db: DbSession
) -> StaffProjectOut:
    return _write(
        db,
        project_id,
        lambda project: delivery.publish_handover(
            db, project, payload.published, payload.expected_revision, ctx.user, client_ip_hash(request)
        ),
    )


@router.post(
    "/changes",
    status_code=status.HTTP_201_CREATED,
    response_model=StaffProjectOut,
    responses=CONFLICT,
    dependencies=[Depends(_changes_enabled)],
    summary="Draft a scope change with its effect on scope, price and time",
)
def create_change(
    project_id: uuid.UUID, payload: ChangeIn, request: Request, response: Response, ctx: Admin, db: DbSession
) -> StaffProjectOut:
    def work(project: CommercialProject) -> None:
        _change, created = delivery.create_change(db, project, payload, ctx.user, client_ip_hash(request))
        if not created:
            response.status_code = status.HTTP_200_OK

    return _write(db, project_id, work)


@router.put(
    "/changes/{change_id}",
    response_model=StaffProjectOut,
    responses=CONFLICT,
    dependencies=[Depends(_changes_enabled)],
    summary="Edit a drafted scope change (fixed once it is proposed)",
)
def update_change(
    project_id: uuid.UUID, change_id: uuid.UUID, payload: ChangeUpdate, request: Request, ctx: Admin, db: DbSession
) -> StaffProjectOut:
    return _write(
        db,
        project_id,
        lambda project: delivery.update_change(
            db,
            project,
            delivery.change_of(db, project, change_id),
            payload,
            payload.expected_revision,
            ctx.user,
            client_ip_hash(request),
        ),
    )


@router.post(
    "/changes/{change_id}/propose",
    response_model=StaffProjectOut,
    responses=CONFLICT,
    dependencies=[Depends(_changes_enabled)],
    summary="Put a drafted scope change to the customer",
)
def propose_change(
    project_id: uuid.UUID, change_id: uuid.UUID, payload: ChangeStep, request: Request, ctx: Admin, db: DbSession
) -> StaffProjectOut:
    return _write(
        db,
        project_id,
        lambda project: delivery.propose_change(
            db,
            project,
            delivery.change_of(db, project, change_id),
            payload.expected_revision,
            ctx.user,
            client_ip_hash(request),
        ),
    )


@router.post(
    "/changes/{change_id}/withdraw",
    response_model=StaffProjectOut,
    responses=CONFLICT,
    dependencies=[Depends(_changes_enabled)],
    summary="Withdraw a scope change the customer has not answered",
)
def withdraw_change(
    project_id: uuid.UUID, change_id: uuid.UUID, payload: ChangeStep, request: Request, ctx: Admin, db: DbSession
) -> StaffProjectOut:
    return _write(
        db,
        project_id,
        lambda project: delivery.withdraw_change(
            db,
            project,
            delivery.change_of(db, project, change_id),
            payload.expected_revision,
            ctx.user,
            client_ip_hash(request),
        ),
    )
