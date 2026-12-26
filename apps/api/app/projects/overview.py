"""What the project waits for, what the team does, what was confirmed last and what comes next. No database here.

Everything is derived from recorded facts; nothing is estimated. A stage has no date the system checks, so the next
result carries the indicative timing staff wrote and no countdown.
"""

from __future__ import annotations

from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Literal, Protocol

from app.projects.delivery_schemas import (
    ConfirmedOut,
    DependencyOut,
    DocumentCounts,
    ExpectedItem,
    NextResultOut,
    OverviewOut,
    ResultState,
    WorkItem,
)

DECIDERS = ("owner", "billing")
FINISHED = ("completed", "maintenance")


class Stage(Protocol):
    title: str
    status: str
    indicative_timing: str | None
    waiting_on: str
    dependency: str | None
    completed_at: datetime | None


@dataclass(frozen=True)
class Pending:
    """A document version or a scope change that waits for the customer's decision."""

    kind: Literal["decide_document", "decide_change"]
    title: str
    version: int | None = None
    detail: str | None = None


def _expected(status: str, role: str, stages: Sequence[Stage], pending: Iterable[Pending]) -> list[ExpectedItem]:
    decides = role in DECIDERS
    out: list[ExpectedItem] = []
    if status == "awaiting_approval":
        out.append(ExpectedItem(kind="approve_scope", can_act=decides))
    if status == "client_review":
        out.append(ExpectedItem(kind="review_result", can_act=decides))
    out += [
        ExpectedItem(kind=item.kind, title=item.title, version=item.version, detail=item.detail, can_act=decides)
        for item in pending
    ]
    out += [
        ExpectedItem(kind="stage", title=stage.title, detail=stage.dependency, can_act=True)
        for stage in stages
        if stage.waiting_on == "client" and stage.status != "done"
    ]
    return out


def _doing(status: str, stages: Sequence[Stage], open_requests: Iterable[str]) -> list[WorkItem]:
    out: list[WorkItem] = []
    if status == "quotation":
        out.append(WorkItem(kind="prepare_scope"))
    elif status == "approved":
        out.append(WorkItem(kind="prepare_start"))
    elif status == "maintenance":
        out.append(WorkItem(kind="maintenance"))
    active = [stage for stage in stages if stage.status == "in_progress"]
    out += [
        WorkItem(kind="stage", title=stage.title, timing=stage.indicative_timing)
        for stage in active
        if stage.waiting_on != "client"
    ]
    if status == "in_progress" and not active:
        out.append(WorkItem(kind="work"))
    out += [WorkItem(kind="answer_request", title=kind) for kind in open_requests]
    return out


def _dependencies(status: str, offer: Iterable[str], stages: Sequence[Stage]) -> list[DependencyOut]:
    out = [
        DependencyOut(who=stage.waiting_on, text=stage.dependency, stage=stage.title)  # type: ignore[arg-type]
        for stage in stages
        if stage.status != "done" and stage.dependency and stage.waiting_on != "none"
    ]
    if status not in FINISHED:
        out += [DependencyOut(who="offer", text=text) for text in offer]
    return out


def _next(stages: Sequence[Stage]) -> NextResultOut | None:
    for wanted in ("in_progress", "planned"):
        for stage in stages:
            if stage.status == wanted:
                return NextResultOut(
                    title=stage.title, indicative_timing=stage.indicative_timing, in_progress=wanted == "in_progress"
                )
    return None


def build(
    *,
    status: str,
    role: str,
    stages: Sequence[Stage],
    offer_dependencies: Iterable[str] = (),
    pending: Iterable[Pending] = (),
    open_requests: Iterable[str] = (),
    confirmed: Iterable[ConfirmedOut] = (),
    documents: DocumentCounts | None = None,
) -> OverviewOut:
    done = [
        ConfirmedOut(kind="stage", title=stage.title, at=stage.completed_at, by="team")
        for stage in stages
        if stage.status == "done" and stage.completed_at is not None
    ]
    return OverviewOut(
        expected_from_you=_expected(status, role, stages, pending),
        we_are_doing=_doing(status, stages, open_requests),
        last_confirmed=max([*confirmed, *done], key=lambda item: item.at, default=None),
        next_result=_next(stages),
        dependencies=_dependencies(status, offer_dependencies, stages),
        documents=documents,
    )


#: From the state that needs attention most to the one that needs none.
_WEIGHT: tuple[ResultState, ...] = (
    "unavailable",
    "changes_requested",
    "waiting",
    "planned",
    "in_progress",
    "delivered",
    "accepted",
)


def result_state(links: Iterable[ResultState]) -> ResultState:
    """A criterion is only as far as its least finished result: one accepted file does not close it alone."""
    states = list(links)
    return min(states, key=_WEIGHT.index) if states else "none"
