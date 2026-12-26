"""The shared contract (`spec.json`, an identical copy of `apps/web/src/lib/project-brief-spec.json`)."""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

SPEC_FILE = Path(__file__).with_name("spec.json")


@lru_cache(maxsize=1)
def spec() -> dict[str, Any]:
    return json.loads(SPEC_FILE.read_text(encoding="utf-8"))


def label(text: dict[str, str] | None, locale: str, fallback: str) -> str:
    return (text or {}).get("en" if locale == "en" else "bg") or fallback


def fact_text(tool: str, key: str, value: Any, locale: str) -> str:
    """The words for a stored value. A key that is no longer in the contract is shown as it was stored."""
    fact = spec()["tools"].get(tool, {}).get("facts", {}).get(key, {})
    if value is None:
        return label(fact.get("none"), locale, "-")
    options = fact.get("options") or {}
    if isinstance(value, list):
        return ", ".join(label(options.get(item), locale, str(item)) for item in value)
    if isinstance(value, str):
        return label(options.get(value), locale, value)
    number = f"{value:,.2f}".rstrip("0").rstrip(".")
    if locale != "en":
        number = number.replace(",", " ").replace(".", ",")
    unit = UNITS["en" if locale == "en" else "bg"].get(fact.get("unit", ""), "")
    return f"{number} {unit}".strip()


UNITS = {
    "bg": {
        "tasks_month": "задачи/мес.",
        "minutes": "мин",
        "hours_month": "ч/мес.",
        "eur": "€",
        "eur_hour": "€/ч",
        "eur_month": "€/мес.",
        "eur_year": "€/год.",
        "percent": "%",
        "months": "мес.",
        "score": "от 100",
    },
    "en": {
        "tasks_month": "tasks/month",
        "minutes": "min",
        "hours_month": "h/month",
        "eur": "€",
        "eur_hour": "€/h",
        "eur_month": "€/month",
        "eur_year": "€/year",
        "percent": "%",
        "months": "months",
        "score": "out of 100",
    },
}
