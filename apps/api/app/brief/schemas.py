"""Validation of a submitted project brief against the shared contract.

There is no free text here on purpose: every value is a number within bounds or a key of a published list, so a brief
cannot carry names, addresses, secrets or instructions. Anything outside the contract rejects the request.
"""

from __future__ import annotations

import math
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator
from pydantic_core import PydanticCustomError

from app.brief.spec import spec

SCHEMA_VERSION = "1"
MAX_ITEMS = 20

Origin = Literal["entered", "calculated", "estimate", "catalogue", "demo"]
Check = Literal["confirmed", "differs", "not_checked", "other_version"]


def _invalid() -> PydanticCustomError:
    return PydanticCustomError(
        "project_brief", "Проектното резюме не може да бъде прието. Прегледайте го или го премахнете от запитването."
    )


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class BriefFactIn(_Strict):
    key: str = Field(max_length=40)
    origin: Origin
    value: float | str | list[str] | None = None

    @model_validator(mode="before")
    @classmethod
    def _no_booleans(cls, data: Any) -> Any:
        if isinstance(data, dict) and isinstance(data.get("value"), bool):
            raise _invalid()
        return data


class BriefItemIn(_Strict):
    tool: str = Field(max_length=40)
    version: str = Field(min_length=1, max_length=20, pattern=r"^[0-9A-Za-z.\-]+$")
    facts: list[BriefFactIn] = Field(min_length=1, max_length=40)

    @model_validator(mode="after")
    def _matches_contract(self) -> BriefItemIn:
        tool = spec()["tools"].get(self.tool)
        if tool is None or len({fact.key for fact in self.facts}) != len(self.facts):
            raise _invalid()
        for fact in self.facts:
            rule = tool["facts"].get(fact.key)
            if rule is None or fact.origin not in rule["origins"] or not _valid(rule, fact.value):
                raise _invalid()
        return self


class ProjectBriefIn(_Strict):
    schema_version: Literal["1"]
    locale: Literal["bg", "en"]
    goal: str | None = Field(default=None, max_length=40)
    next_step: str | None = Field(default=None, max_length=40)
    constraints: list[str] = Field(default=[], max_length=20)
    open_questions: list[str] = Field(default=[], max_length=20)
    items: list[BriefItemIn] = Field(default=[], max_length=MAX_ITEMS)

    @model_validator(mode="after")
    def _known_keys(self) -> ProjectBriefIn:
        shared = spec()
        ok = (
            (self.goal is None or self.goal in shared["goals"])
            and (self.next_step is None or self.next_step in shared["nextSteps"])
            and _subset(self.constraints, shared["constraints"])
            and _subset(self.open_questions, shared["questions"])
            and len({item.tool for item in self.items}) == len(self.items)
            and bool(self.items or self.goal or self.next_step or self.constraints or self.open_questions)
        )
        if not ok:
            raise _invalid()
        return self


def _subset(values: list[str], allowed: dict[str, Any]) -> bool:
    return len(set(values)) == len(values) and all(value in allowed for value in values)


def _valid(rule: dict[str, Any], value: Any) -> bool:
    if value is None:
        return "none" in rule
    if rule["type"] == "number":
        return (
            isinstance(value, float | int)
            and math.isfinite(value)
            and rule["min"] <= value <= rule["max"]
            and (not rule.get("integer") or float(value).is_integer())
        )
    if rule["type"] == "choice":
        return isinstance(value, str) and value in rule["options"]
    return isinstance(value, list) and 0 < len(value) <= rule["maxItems"] and _subset(value, rule["options"])


# ---------------------------------------------------------------------------------------------- admin


class BriefFactOut(BaseModel):
    key: str
    origin: str
    value: float | str | list[str] | None = None


class BriefItemOut(BaseModel):
    tool: str
    version: str
    # Whether the server got the same result from the submitted inputs; `other_version` = an older formula or list.
    check: Check
    facts: list[BriefFactOut]


class ProjectBriefOut(BaseModel):
    schema_version: str
    locale: str
    goal: str | None = None
    next_step: str | None = None
    constraints: list[str] = []
    open_questions: list[str] = []
    items: list[BriefItemOut] = []
