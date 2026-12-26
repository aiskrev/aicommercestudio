"""Stores a brief and checks its numbers. A result from the browser is information, never an approved price."""

from __future__ import annotations

import hashlib
import hmac
import json
import math
from typing import Any

from app.brief.roi import RoiInputs, calculate, hours_released
from app.brief.schemas import BriefItemIn, Check, ProjectBriefIn
from app.brief.spec import spec

HOURS_INPUTS = ("volume", "minutes", "coverage", "time_reduction", "review_minutes", "exception_rate")
RESULTS = ("hours_released", "realized_savings", "net_monthly", "payback_months", "net_horizon")


def _same(submitted: float | None, expected: float | None) -> bool:
    if submitted is None or expected is None:
        return submitted is expected
    # The site sends results rounded to two decimals.
    return math.isclose(submitted, expected, rel_tol=1e-6, abs_tol=0.006)


def _check_roi(values: dict[str, Any]) -> Check:
    expected: dict[str, float | None] = {}
    if all(key in values for key in HOURS_INPUTS):
        expected["hours_released"] = hours_released(**{key: values[key] for key in HOURS_INPUTS})
    if all(key in values for key in RoiInputs.__dataclass_fields__):
        result = calculate(RoiInputs(**{key: values[key] for key in RoiInputs.__dataclass_fields__}))
        expected.update({key: getattr(result, key) for key in RESULTS})
    submitted = [key for key in RESULTS if key in values]
    if any(key in expected and not _same(values[key], expected[key]) for key in submitted):
        return "differs"
    return "confirmed" if submitted and all(key in expected for key in submitted) else "not_checked"


def _check(item: BriefItemIn) -> Check:
    if item.version != spec()["tools"][item.tool]["version"]:
        return "other_version"
    if item.tool == "roi":
        return _check_roi({fact.key: fact.value for fact in item.facts})
    return "not_checked"


def stored(brief: ProjectBriefIn) -> dict[str, Any]:
    data = brief.model_dump(mode="json")
    for item, submitted in zip(data["items"], brief.items, strict=True):
        item["check"] = _check(submitted)
    return data


def fingerprint(payload: dict[str, Any], secret_key: str) -> str:
    """Keyed digest of the submitted content, to tell a repeat of one operation from a different enquiry."""
    body = json.dumps(payload, sort_keys=True, ensure_ascii=False, separators=(",", ":"))
    return hmac.new(secret_key.encode(), f"submission:{body}".encode(), hashlib.sha256).hexdigest()


def key_hash(submission_key: str) -> str:
    return hashlib.sha256(submission_key.encode()).hexdigest()
