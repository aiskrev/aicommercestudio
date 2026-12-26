from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel

Status = Literal["ok", "empty", "no_source"]


class Metric(BaseModel):
    """One figure with what it means. `value` is empty when there is nothing to count from: that is not a zero."""

    key: str
    # "now" counts the present state; "period" counts what happened between the two dates.
    basis: Literal["now", "period"]
    unit: Literal["count", "minutes", "eur"]
    value: float | None
    # How many records the figure was computed from, and how many it could have covered.
    counted: int
    of: int
    status: Status


class QuotationRow(BaseModel):
    lead_reference: str
    proposal_id: str
    version: int
    status: Literal["published", "accepted", "declined", "withdrawn", "expired"]
    published_at: datetime
    valid_until: date | None
    decided_at: datetime | None


class Cohort(BaseModel):
    """Enquiries of the period followed for `window_days`. `share` only when all of them had the whole window."""

    window_days: int
    enquiries: int
    accepted: int
    mature: bool
    share: float | None


class Gap(BaseModel):
    key: str
    count: int


class BusinessOut(BaseModel):
    period_from: date
    period_to: date
    timezone: str
    generated_at: datetime
    # Records left out as demonstration data.
    excluded_demo: int
    metrics: list[Metric]
    cohort: Cohort
    quotations: list[QuotationRow]
    gaps: list[Gap]


class ModuleOut(BaseModel):
    key: str
    enabled: bool


class CheckOut(BaseModel):
    finished_at: datetime
    age_hours: int
    stale: bool
    host: str
    pages: int
    problems: int
    findings: dict[str, list[str]]


class TechnicalOut(BaseModel):
    modules: list[ModuleOut]
    # The last check that finished. Missing until `site-check` has run once.
    last_check: CheckOut | None
    # Time of a later attempt that did not finish.
    failed_since: datetime | None
    stale_after_hours: int
