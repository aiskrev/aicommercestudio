"""The customer's answer to a proposed scope change (docs/COMMERCIAL_PROJECTS.md). Off with `PROJECT_CHANGES_ENABLED`.

Same rules as the projects routes: a customer session, the caller's own workspace, a project looked up inside that
workspace only and `no-store` answers. The changes themselves are part of the project's detail.
"""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Request, status

from app.deps import AppSettings, DbSession, client_ip_hash
from app.errors import ApiError
from app.projects import delivery, service
from app.projects.delivery_schemas import ChangeDecision
from app.projects.schemas import ProjectDetailOut
from app.routers.accounts import Account
from app.routers.projects import Workspace, _enabled, _no_store, _raise, _write_limit


def _changes_enabled() -> None:
    if not delivery.changes_on():
        raise ApiError(status.HTTP_404_NOT_FOUND, "Not found.", "not_found")


router = APIRouter(
    prefix="/api/projects/{project_id}",
    tags=["projects"],
    dependencies=[Depends(_enabled), Depends(_changes_enabled), Depends(_no_store)],
)


@router.post(
    "/changes/{change_id}/decision",
    response_model=ProjectDetailOut,
    summary="Agree with or decline a proposed scope change (owner or billing member; once)",
)
def decide_change(
    project_id: uuid.UUID,
    change_id: uuid.UUID,
    payload: ChangeDecision,
    request: Request,
    account: Account,
    ctx: Workspace,
    db: DbSession,
    settings: AppSettings,
) -> ProjectDetailOut:
    _write_limit(account, settings)
    try:
        # Project first, then the change: staff lock in the same order, so an answer and a withdrawal cannot both win.
        project = service.project_of(db, ctx.workspace.id, project_id, lock=True)
        change = delivery.change_of(db, project, change_id, client=True)
        delivery.decide_change(db, project, change, payload, account.account, ctx.role, client_ip_hash(request))
    except service.ProjectError as exc:
        db.rollback()
        raise _raise(exc) from exc
    return service.client_detail(db, project, account.account.id, ctx.role)
