"""FastAPI application factory."""

from __future__ import annotations

import logging
import os
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.engine import make_url
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.assessments.registry import registry as assessment_registry
from app.compliance import events as _compliance_events  # noqa: F401
from app.config import Settings, get_settings
from app.crm import schedule as crm_schedule
from app.errors import error_body
from app.i18n import Locale, error_message, request_locale, validation_message
from app.logging_config import configure_logging
from app.middleware import BodySizeLimitMiddleware, RequestContextMiddleware
from app.routers import (
    account_requests,
    accounts,
    admin,
    admin_analytics,
    admin_auth,
    admin_catalogue,
    admin_compliance,
    admin_control,
    admin_crm,
    admin_opportunities,
    admin_project_delivery,
    admin_project_documents,
    admin_projects,
    admin_staff,
    admin_today,
    advisor,
    analytics,
    assessments,
    billing,
    catalogue,
    compliance,
    configurator,
    demos,
    health,
    marketing,
    ops,
    ops_platform,
    ops_reports,
    portal,
    project_delivery,
    project_documents,
    projects,
    public,
    quotations,
    quote_basket,
    readiness,
    solution,
    team,
    workspace,
    zone,
)

logger = logging.getLogger(__name__)

CATALOGUE_EDITOR_FIELDS = frozenset({"translations", "capabilities", "deliverables", "service", "families"})


def _error_field(loc: tuple[Any, ...]) -> str | None:
    """Form field name for an error location. Nested AI Managed Services fields map to the form's
    `ai_<name>` fields; list indexes (e.g. tools.1) map to the list field."""
    if len(loc) < 2 or loc[0] not in ("body", "query", "path"):
        return None
    names = [str(part) for part in loc[1:] if isinstance(part, str)]
    if not names:
        return None
    # Catalogue editor bodies are nested per locale and per list item: keep the full path
    # (e.g. "translations.en.summary", "capabilities.2.bg.title") so the editor can place the error.
    if loc[0] == "body" and names[0] in CATALOGUE_EDITOR_FIELDS:
        return ".".join(str(part) for part in loc[1:])
    field = names[-1]
    if "ai_managed" in names[:-1]:
        return field if field.startswith("ai_") else f"ai_{field}"
    return field


def _translate_error(error: dict[str, Any], locale: Locale = "bg") -> dict[str, str | None]:
    if "project_brief" in error.get("loc", ()):
        # The visitor cannot fix one line of the contract; the form offers to review or remove the whole brief.
        return {
            "field": "project_brief",
            "message": validation_message("project_brief", locale),
            "type": "project_brief",
        }
    field = _error_field(tuple(error.get("loc", ())))
    err_type = error.get("type", "")
    ctx = error.get("ctx") or {}
    if err_type == "value_error" and field == "email":
        message = validation_message("email", locale)
    elif err_type == "value_error" and locale == "bg" and ctx.get("error"):
        message = str(ctx["error"])
    else:
        message = validation_message(err_type, locale, ctx) or validation_message("value_error", locale)
    return {"field": field, "message": message, "type": err_type}


def database_role_warning(settings: Settings) -> str | None:
    """Production should connect as the restricted role (docs/SECURITY.md, H-1). Not a start-up failure (the accounts
    and portal gates already refuse the wrong role where it matters), but never silent either."""
    if settings.is_production and make_url(settings.database_url).username != "acs_app_api":
        return "the API is connected to the database as a role other than acs_app_api (H-1); run db-role-check"
    return None


def rate_limit_backend_error(settings: Settings, workers: str | None) -> str | None:
    """Per-process counters stop being a limit once a second API process exists (audit SEC-05)."""
    try:
        count = int(workers or 1)
    except ValueError:
        return None
    if settings.is_production and count > 1 and settings.rate_limit_backend != "postgres":
        return f"WEB_CONCURRENCY={count} with in-memory rate limits: each process would count separately"
    return None


def create_app(settings: Settings | None = None) -> FastAPI:
    explicit_settings = settings  # None: the size guard then reads the live settings on every request
    settings = settings or get_settings()
    configure_logging(settings.log_level)
    if problem := rate_limit_backend_error(settings, os.environ.get("WEB_CONCURRENCY")):
        raise RuntimeError(f"{problem}. Set RATE_LIMIT_BACKEND=postgres, or run one API process.")
    if settings.is_production and not settings.admin_mfa_required:
        # Not a start-up failure (that would lock staff out): check `python -m app.cli mfa-status`, then switch it on.
        logger.warning("admin_mfa_not_required", extra={"detail": "ADMIN_MFA_REQUIRED is off; run mfa-status"})
    if warning := database_role_warning(settings):
        if not settings.allow_owner_database_role:
            # Fail closed (audit SEC-02): an API running as the schema owner is not under row-level security.
            # Only the API process gets here; migrations and the maintenance job use the owner on purpose (the CLI).
            raise RuntimeError(
                f"{warning}. Set API_DB_USER=acs_app_api, or ALLOW_OWNER_DATABASE_ROLE=true to accept it."
            )
        logger.warning("db_role_not_restricted", extra={"detail": warning})
    # Load and validate every assessment definition now: a broken definition stops the start-up
    # (and CI) instead of failing in a visitor's request.
    assessment_registry()
    # The same for the working schedule: a wrong file must not surface as a failure in the middle of the day.
    crm_schedule.load(settings.crm_schedule_file)

    app = FastAPI(
        title=settings.app_name,
        version="0.1.0",
        description="Backend API for the A.I. Commerce Studio website and admin panel.",
        docs_url="/api/docs" if settings.docs_enabled else None,
        redoc_url=None,
        openapi_url="/api/openapi.json" if settings.docs_enabled else None,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "DELETE"],
        allow_headers=["Content-Type", "X-CSRF-Token", "X-Request-ID"],
        max_age=600,
    )
    app.add_middleware(RequestContextMiddleware, settings=settings)
    app.add_middleware(BodySizeLimitMiddleware, max_bytes=settings.max_request_body_bytes, settings=explicit_settings)

    def _request_id(request: Request) -> str | None:
        return getattr(request.state, "request_id", None)

    @app.exception_handler(StarletteHTTPException)
    async def _http_handler(request: Request, exc: StarletteHTTPException) -> JSONResponse:
        body = error_body(exc.status_code, exc.detail, getattr(exc, "code", None), _request_id(request))
        # Localize the human-readable message by stable error code (Accept-Language: bg | en).
        if isinstance(body["detail"], str):
            body["detail"] = error_message(body["code"], request_locale(request), body["detail"])
        if getattr(exc, "errors", None):
            body["errors"] = exc.errors
        return JSONResponse(status_code=exc.status_code, content=body, headers=getattr(exc, "headers", None))

    @app.exception_handler(RequestValidationError)
    async def _validation_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
        locale = request_locale(request)
        body = error_body(422, error_message("validation_error", locale, ""), "validation_error", _request_id(request))
        body["errors"] = [_translate_error(e, locale) for e in exc.errors()]
        return JSONResponse(status_code=422, content=body)

    @app.exception_handler(Exception)
    async def _unhandled_handler(request: Request, exc: Exception) -> JSONResponse:
        logger.exception("unhandled_error", exc_info=exc)
        message = error_message("internal_error", request_locale(request), "")
        body = error_body(500, message, "internal_error", _request_id(request))
        return JSONResponse(status_code=500, content=body)

    app.include_router(health.router)
    app.include_router(public.router)
    app.include_router(catalogue.router)
    app.include_router(advisor.router)
    app.include_router(readiness.router)
    app.include_router(team.router)
    app.include_router(solution.router)
    app.include_router(configurator.router)
    app.include_router(quote_basket.router)
    app.include_router(quotations.public)
    app.include_router(quotations.staff)
    app.include_router(projects.router)
    app.include_router(admin_projects.router)
    app.include_router(project_delivery.router)
    app.include_router(admin_project_delivery.router)
    app.include_router(project_documents.router)
    app.include_router(admin_project_documents.router)
    app.include_router(admin_crm.router)
    app.include_router(admin_today.router)
    app.include_router(demos.router)
    app.include_router(assessments.router)
    app.include_router(admin_auth.router)
    app.include_router(admin.router)
    app.include_router(admin_catalogue.router)
    app.include_router(admin_opportunities.router)
    app.include_router(admin_staff.router)
    app.include_router(ops.router)
    app.include_router(ops_platform.router)
    app.include_router(ops_reports.router)
    app.include_router(portal.staff)
    app.include_router(portal.client)
    app.include_router(accounts.router)
    app.include_router(account_requests.router)
    app.include_router(workspace.router)
    app.include_router(billing.router)
    app.include_router(zone.router)
    app.include_router(analytics.router)
    app.include_router(admin_analytics.router)
    app.include_router(admin_control.router)
    app.include_router(compliance.router)
    app.include_router(admin_compliance.router)
    app.include_router(marketing.router)
    return app


app = create_app()
