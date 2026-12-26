"""Demonstrations with branches: three processes a visitor can follow, refuse and repeat (docs/AI_DEMONSTRATIONS.md).

Same rules as `engine.py`: invented data, no AI provider, nothing stored and nothing executed. What differs is that the
visitor decides at the points where a person has to decide. The whole state is the chosen case and the list of decisions
so far; every request replays that list from the beginning. A refusal therefore really ends the path: the action after
it is `stopped`, the only decision left is to try again, and any other decision is refused by the server.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Literal

from app.ai.policy import ActionType, evaluate
from app.demos.engine import DemoInputError

CASES = ("normal", "missing", "person")
DECISIONS = ("provide", "take_over", "approve", "refuse", "retry")
STAGES = ("received", "rules", "clarify", "model", "result_rules", "approval", "action")
# Who does the work of a stage. "model" is a prepared example: no model is called.
ACTORS = {
    "received": "system",
    "rules": "rule",
    "clarify": "person",
    "model": "model",
    "result_rules": "rule",
    "approval": "person",
    "action": "system",
}
MAX_ATTEMPTS = 3
# The longest path: the question answered, two refusals with a new attempt each, and the last decision.
MAX_DECISIONS = 2 * MAX_ATTEMPTS


@dataclass(frozen=True)
class Flow:
    key: str
    # What would happen after the approval; the approval policy of the platform says that a person must allow it.
    action: ActionType
    service: str
    input_checks: tuple[str, ...]
    model_items: tuple[str, ...]
    result_checks: tuple[str, ...]


FLOWS: dict[str, Flow] = {
    flow.key: flow
    for flow in (
        Flow(
            "quote_request",
            ActionType.SEND_MESSAGE,
            "automation",
            ("contact_present", "scope_present", "usual_terms"),
            ("scope_from_request", "open_questions"),
            ("no_price_in_draft", "no_promised_deadline"),
        ),
        Flow(
            "order_stock",
            ActionType.MODIFY_ORDER,
            "integrations",
            ("payment_confirmed", "stock_compared", "customer_agrees_to_wait"),
            ("options_for_customer", "message_text"),
            ("order_unchanged", "only_real_stock"),
        ),
        Flow(
            "document_intake",
            ActionType.ACCESS_SENSITIVE_DATA,
            "automation",
            ("supplier_known", "number_and_date", "amounts_add_up"),
            ("fields_from_document", "suggested_category"),
            ("no_guessed_values", "not_a_duplicate"),
        ),
    )
}


@dataclass
class _State:
    point: Literal["clarify", "approval", "stopped", "done"]
    refused_at: str | None = None
    attempt: int = 1
    clarified: bool = False
    # Grows only when an approval is refused and tried again: the next draft is a different one.
    draft: int = 1


def _allowed(case: str, state: _State) -> list[str]:
    if state.point == "clarify":
        return ["provide" if case == "missing" else "take_over", "refuse"]
    if state.point == "approval":
        return ["approve", "refuse"]
    if state.point == "stopped" and state.attempt < MAX_ATTEMPTS:
        return ["retry"]
    return []


def _apply(case: str, state: _State, decision: str) -> None:
    if decision not in _allowed(case, state):
        raise DemoInputError("decision_not_allowed")
    if decision == "refuse":
        state.refused_at, state.point = state.point, "stopped"
    elif decision == "retry":
        state.attempt += 1
        if state.refused_at == "approval":
            state.draft += 1
            state.point = "approval"
        else:
            state.point = "clarify"
        state.refused_at = None
    elif decision == "approve":
        state.point = "done"
    else:
        state.clarified = True
        state.point = "approval"


def _replay(case: str, decisions: list[str]) -> _State:
    state = _State("approval" if case == "normal" else "clarify")
    for decision in decisions:
        _apply(case, state, decision)
    return state


def _stages(flow: Flow, case: str, state: _State) -> list[dict[str, Any]]:
    clear = case == "normal" or state.clarified

    def stage(key: str, status: str, code: str, items: tuple[str, ...] = ()) -> dict[str, Any]:
        return {"key": key, "actor": ACTORS[key], "status": status, "code": code, "items": list(items)}

    def later(key: str) -> dict[str, Any]:
        return stage(key, "not_reached", "not_reached")

    if case == "normal":
        clarify = stage("clarify", "not_needed", "nothing_to_clarify")
    elif state.clarified:
        clarify = stage("clarify", "done", f"{flow.key}_{'provided' if case == 'missing' else 'decided'}")
    elif state.point == "clarify":
        clarify = stage("clarify", "waiting", f"{flow.key}_{'ask' if case == 'missing' else 'needs_person'}")
    else:
        clarify = stage("clarify", "refused", "refused_here")

    approval = {
        "approval": ("waiting", f"{flow.key}_approve"),
        "stopped": ("refused", "refused_here"),
        "done": ("done", "approved_here"),
    }.get(state.point, ("not_reached", "not_reached"))
    action = {
        "done": ("simulated", f"{flow.key}_would_run"),
        "stopped": ("stopped", "action_stopped"),
    }.get(state.point, ("not_reached", "not_reached"))
    return [
        stage("received", "done", f"{flow.key}_received"),
        stage("rules", "done", f"{flow.key}_rules", flow.input_checks)
        if clear
        else stage("rules", "flagged", f"{flow.key}_{case}", flow.input_checks),
        clarify,
        stage("model", "done", f"{flow.key}_draft_{min(state.draft, 2)}", flow.model_items)
        if clear
        else later("model"),
        stage("result_rules", "done", "result_checked", flow.result_checks) if clear else later("result_rules"),
        stage("approval", *approval) if clear else later("approval"),
        stage("action", *action),
    ]


def _record(flow: Flow, case: str, state: _State) -> list[dict[str, Any]]:
    """The invented record, before the process and as it is now. `by` names who changed the line."""
    clear = case == "normal" or state.clarified
    detail = {"normal": "ok", "missing": "missing", "person": "special"}[case]
    settled = {"normal": "ok", "missing": "provided", "person": "decided"}[case]
    status = {
        "clarify": "status_waiting_info" if case == "missing" else "status_waiting_person",
        "approval": "status_waiting_approval",
        "stopped": "status_refused",
        "done": "status_approved",
    }[state.point]
    rows = [
        ("request", f"{flow.key}_request", f"{flow.key}_request", None),
        ("detail", f"{flow.key}_detail_{detail}", f"{flow.key}_detail_{settled if clear else detail}", "person"),
        ("draft", "draft_none", f"{flow.key}_result_{min(state.draft, 2)}" if clear else "draft_none", "model"),
        ("status", "status_new", status, "rule" if state.point in ("clarify", "approval") else "person"),
    ]
    return [
        {"key": key, "before": before, "after": after, "by": by if before != after else None}
        for key, before, after, by in rows
    ]


def run(flow: Flow, case: str, decisions: list[str]) -> dict[str, Any]:
    """The state after the decisions. The same case and decisions always give the same answer."""
    if case not in CASES:
        raise DemoInputError("option_not_allowed")
    state = _replay(case, decisions)
    policy = evaluate(flow.action)
    return {
        "flow": flow.key,
        "case": case,
        "simulated": True,
        "executed": False,
        "state": {"done": "finished", "stopped": "stopped"}.get(state.point, "waiting"),
        "attempt": state.attempt,
        "attempts": MAX_ATTEMPTS,
        "allowed": _allowed(case, state),
        "stages": _stages(flow, case, state),
        "record": _record(flow, case, state),
        "risk": policy.risk.value,
        "requires_approval": policy.requires_approval,
        "service": flow.service,
    }


def paths(case: str) -> list[list[str]]:
    """Every list of decisions the server accepts for a case (it is short: the attempts are limited)."""
    found: list[list[str]] = []
    waiting: list[list[str]] = [[]]
    while waiting:
        decisions = waiting.pop()
        found.append(decisions)
        waiting.extend([*decisions, decision] for decision in _allowed(case, _replay(case, decisions)))
    return found


def manifest() -> dict[str, Any]:
    """What the page needs to know: `app/demos/flows.json` and its web copy `lib/demo-flows.json` are this."""
    codes: set[str] = set()
    for flow in FLOWS.values():
        for case in CASES:
            for decisions in paths(case):
                result = run(flow, case, decisions)
                for stage in result["stages"]:
                    codes.update([stage["code"], *stage["items"]])
                for row in result["record"]:
                    codes.update([row["before"], row["after"]])
    return {
        "flows": {flow.key: {"service": flow.service} for flow in FLOWS.values()},
        "cases": list(CASES),
        "decisions": list(DECISIONS),
        "stages": [{"key": key, "actor": ACTORS[key]} for key in STAGES],
        "codes": sorted(codes),
    }
