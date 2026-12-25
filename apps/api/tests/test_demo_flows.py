"""Demonstrations with branches (app/demos/flows.py): a refusal really stops, nothing is stored, nothing is executed."""

from __future__ import annotations

import ast
import json
from pathlib import Path

import pytest
from sqlalchemy import func, select

from app.ai.policy import evaluate
from app.config import get_settings
from app.db import Base
from app.demos import flows

API = "/api/public/demos/flows"
ALL = [(key, case) for key in flows.FLOWS for case in flows.CASES]


@pytest.fixture
def enabled(monkeypatch):
    monkeypatch.setattr(get_settings(), "demo_flows_enabled", True)


def post(client, flow: str, case: str, decisions: list[str] | None = None, **extra):
    return client.post(f"{API}/{flow}/run", json={"case": case, "decisions": decisions or []}, **extra)


def by_key(result: dict) -> dict[str, dict]:
    return {stage["key"]: stage for stage in result["stages"]}


def first_decision(case: str) -> list[str]:
    return {"normal": [], "missing": ["provide"], "person": ["take_over"]}[case]


def test_the_route_is_hidden_while_the_switch_is_off(client):
    assert get_settings().demo_flows_enabled is False
    response = post(client, "quote_request", "normal")
    assert response.status_code == 404 and response.json()["code"] == "not_found"


@pytest.mark.parametrize(("flow", "case"), ALL)
def test_every_process_has_a_normal_a_missing_and_a_person_case(client, enabled, flow, case):
    response = post(client, flow, case)
    assert response.status_code == 200, response.text
    assert "no-store" in response.headers["cache-control"] and "set-cookie" not in response.headers
    out = response.json()
    assert [stage["key"] for stage in out["stages"]] == list(flows.STAGES)
    assert out["simulated"] is True and out["executed"] is False and out["state"] == "waiting"
    stages = by_key(out)
    if case == "normal":
        assert stages["clarify"]["status"] == "not_needed" and stages["approval"]["status"] == "waiting"
        assert out["allowed"] == ["approve", "refuse"]
    else:
        # Nothing is proposed before a person has answered the question or taken the case over.
        assert stages["rules"]["status"] == "flagged" and stages["clarify"]["status"] == "waiting"
        assert {stages[key]["status"] for key in ("model", "result_rules", "approval", "action")} == {"not_reached"}
        assert out["allowed"] == ["provide" if case == "missing" else "take_over", "refuse"]


@pytest.mark.parametrize(("flow", "case"), ALL)
def test_an_approval_is_always_needed_and_only_then_the_action_is_shown(client, enabled, flow, case):
    path = first_decision(case)
    waiting = post(client, flow, case, path).json()
    assert waiting["requires_approval"] is True and evaluate(flows.FLOWS[flow].action).requires_approval is True
    assert by_key(waiting)["action"]["status"] == "not_reached"
    done = post(client, flow, case, [*path, "approve"]).json()
    assert done["state"] == "finished" and done["allowed"] == [] and done["executed"] is False
    assert by_key(done)["action"]["status"] == "simulated"


@pytest.mark.parametrize(("flow", "case"), ALL)
def test_a_refusal_stops_the_next_action_and_the_server_refuses_to_go_on(client, enabled, flow, case):
    for path in ([], first_decision(case)):
        refused = post(client, flow, case, [*path, "refuse"]).json()
        assert refused["state"] == "stopped" and refused["allowed"] == ["retry"]
        assert by_key(refused)["action"]["status"] == "stopped"
        assert {row["key"]: row["after"] for row in refused["record"]}["status"] == "status_refused"
        for decision in ("approve", "provide", "take_over", "refuse"):
            answer = post(client, flow, case, [*path, "refuse", decision])
            assert answer.status_code == 422 and answer.json()["code"] == "decision_not_allowed", decision


@pytest.mark.parametrize("flow", sorted(flows.FLOWS))
def test_a_refused_draft_is_prepared_again_a_limited_number_of_times(client, enabled, flow):
    first = post(client, flow, "normal").json()
    second = post(client, flow, "normal", ["refuse", "retry"]).json()
    assert second["attempt"] == 2 and by_key(second)["approval"]["status"] == "waiting"
    assert by_key(second)["model"]["code"] != by_key(first)["model"]["code"]
    last = post(client, flow, "normal", ["refuse", "retry", "refuse", "retry", "refuse"]).json()
    assert last["attempt"] == last["attempts"] == 3 and last["allowed"] == [] and last["state"] == "stopped"
    # A question that was refused is asked again; the draft still waits for the answer.
    again = post(client, flow, "missing", ["refuse", "retry"]).json()
    assert by_key(again)["clarify"]["status"] == "waiting" and by_key(again)["model"]["status"] == "not_reached"


@pytest.mark.parametrize("flow", sorted(flows.FLOWS))
def test_the_record_changes_only_when_its_step_is_reached(flow):
    item = flows.FLOWS[flow]

    def rows(case: str, decisions: list[str]) -> dict[str, dict]:
        return {row["key"]: row for row in flows.run(item, case, decisions)["record"]}

    waiting = rows("missing", [])
    assert waiting["draft"]["after"] == waiting["draft"]["before"] and waiting["detail"]["by"] is None
    provided = rows("missing", ["provide"])
    assert provided["detail"]["by"] == "person" and provided["draft"]["by"] == "model"
    assert provided["detail"]["before"] == waiting["detail"]["before"]  # "before" never moves
    assert provided["request"]["before"] == provided["request"]["after"]


def test_every_accepted_path_is_deterministic_and_short():
    assert max(len(path) for case in flows.CASES for path in flows.paths(case)) == flows.MAX_DECISIONS
    for key, case in ALL:
        accepted = flows.paths(case)
        for decisions in accepted:
            first = flows.run(flows.FLOWS[key], case, decisions)
            assert first == flows.run(flows.FLOWS[key], case, decisions)
            assert first["executed"] is False
            action = by_key(first)["action"]["status"]
            assert (action == "simulated") is (decisions[-1:] == ["approve"])


def test_only_the_listed_input_is_accepted(client, enabled):
    assert post(client, "no_such", "normal").json()["code"] == "demo_not_found"
    for body in (
        {},
        {"case": "other"},
        {"case": "normal", "decisions": ["delete"]},
        {"case": "normal", "decisions": ["refuse", "retry"] * 6},
        {"case": "normal", "note": "x"},
    ):
        assert client.post(f"{API}/quote_request/run", json=body).status_code == 422, body


def test_a_repeated_request_creates_nothing(client, enabled, db):
    def counts() -> dict[str, int]:
        return {t.name: db.scalar(select(func.count()).select_from(t)) for t in Base.metadata.sorted_tables}

    before = counts()
    for _ in range(3):
        assert post(client, "order_stock", "missing", ["provide", "approve"]).status_code == 200
    after = counts()
    # The shared rate limiter may count requests; no business table changes.
    changed = {name for name in before if before[name] != after[name]}
    assert not {name for name in changed if "rate" not in name}, changed


def test_the_decisions_have_their_own_limit(client, enabled, monkeypatch):
    monkeypatch.setattr(get_settings(), "demo_rate_limit", 1)
    headers = {"X-Forwarded-For": "10.77.9.1"}
    answers = [post(client, "quote_request", "normal", headers=headers).status_code for _ in range(5)]
    assert answers == [200, 200, 200, 200, 429]


def test_the_engine_stores_nothing_and_calls_nobody():
    tree = ast.parse(Path(flows.__file__).read_text(encoding="utf-8"))
    imported = {node.module for node in ast.walk(tree) if isinstance(node, ast.ImportFrom)}
    imported |= {alias.name for node in ast.walk(tree) if isinstance(node, ast.Import) for alias in node.names}
    assert imported == {"__future__", "dataclasses", "typing", "app.ai.policy", "app.demos.engine"}


def test_the_shared_file_is_current():
    path = Path(flows.__file__).with_name("flows.json")
    assert json.loads(path.read_text(encoding="utf-8")) == flows.manifest()
