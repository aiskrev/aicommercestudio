"""The owner's control panel (docs/CONTROL_PANEL.md). Business figures are for administrators; the state of the public
site holds no personal data and is readable by every staff role. Nothing here starts a check or changes anything."""

from __future__ import annotations

from datetime import date, timedelta
from typing import Annotated

from fastapi import APIRouter, Query, Request, Response, status
from fastapi.responses import PlainTextResponse

from app import audit
from app.control import business, service
from app.control.schemas import BusinessOut, TechnicalOut
from app.deps import Admin, AppSettings, DbSession, Staff, client_ip_hash
from app.errors import ApiError
from app.models import utcnow

router = APIRouter(prefix="/api/admin/control", tags=["admin-control"])

MAX_DAYS = 366
From = Annotated[date | None, Query(alias="from", description="First day, Europe/Sofia")]
To = Annotated[date | None, Query(alias="to", description="Last day, included")]


def _period(first: date | None, last: date | None) -> tuple[date, date]:
    last = last or utcnow().astimezone(business.SOFIA).date()
    first = first or last - timedelta(days=29)
    if first > last or (last - first).days >= MAX_DAYS:
        raise ApiError(status.HTTP_422_UNPROCESSABLE_CONTENT, "The period is not valid.", "period_invalid")
    return first, last


@router.get("/business", response_model=BusinessOut, summary="Business figures of a period, with what each one means")
def business_figures(
    ctx: Admin, db: DbSession, settings: AppSettings, response: Response, first: From = None, last: To = None
) -> BusinessOut:
    response.headers["Cache-Control"] = "no-store"
    return business.business(db, settings, *_period(first, last))


@router.get(
    "/business.csv", response_class=PlainTextResponse, summary="The same figures as CSV (formula-safe, audited)"
)
def business_csv(
    request: Request, ctx: Admin, db: DbSession, settings: AppSettings, first: From = None, last: To = None
) -> PlainTextResponse:
    data = business.business(db, settings, *_period(first, last))
    audit.record(
        db,
        "control.export",
        actor=ctx.user,
        entity_type="control",
        details={"from": data.period_from.isoformat(), "to": data.period_to.isoformat()},
        ip_hash=client_ip_hash(request),
    )
    db.commit()
    return PlainTextResponse(
        business.export_csv(data),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": 'attachment; filename="figures.csv"',
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.get("/technical", response_model=TechnicalOut, summary="Optional parts (on or off) and the last site check")
def technical(ctx: Staff, db: DbSession, settings: AppSettings, response: Response) -> TechnicalOut:
    response.headers["Cache-Control"] = "no-store"
    return service.technical(db, settings)
