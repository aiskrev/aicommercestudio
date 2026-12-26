"""Total cost and care guide in an enquiry: a missing price reaches the CRM by name, never as zero. Synthetic data."""

from __future__ import annotations

from sqlalchemy import select

from app.brief.spec import fact_text, spec
from app.models import Lead
from tests.conftest import lead_payload, valid_token
from tests.test_project_brief import _facts, brief, on  # noqa: F401  (fixture)

COST = {
    "horizon": 12,
    "package": "store_complete",
    "care_plans": ["commerce"],
    "one_time_known": 1100,
    "monthly_known": 80,
    "total_known": 2060,
    "starting_prices": 2,
    "own_amounts": 0,
    "unknown_parts": 2,
    "unknown_items": ["service_integrations", "external_domain"],
}
CARE = {
    "outcome": "care",
    "plan": "commerce",
    "alternative": "automation",
    "open_points": ["response_time", "human_approval", "platform"],
}


def _item(tool: str, facts: dict) -> dict:
    return {"tool": tool, "version": spec()["tools"][tool]["version"], "facts": _facts(facts, "calculated")}


def _send(client, items: list[dict]):
    body = lead_payload(form_token=valid_token(), project_brief=brief(items=items))
    return client.post("/api/public/leads", json=body)


def _cost_item(**overrides) -> dict:
    entered = {"horizon", "package", "care_plans"}
    item = _item("total_cost", COST | overrides)
    for fact in item["facts"]:
        if fact["key"] in entered:
            fact["origin"] = "entered"
    return item


def test_a_store_with_an_unpriced_erp_arrives_with_its_missing_item(admin_client, on, db):  # noqa: F811
    response = _send(admin_client, [_cost_item(), _item("care", CARE)])
    assert response.status_code == 201, response.text
    lead = db.scalar(select(Lead))
    detail = admin_client.get(f"/api/admin/leads/{lead.id}")
    assert detail.status_code == 200
    stored = {
        item["tool"]: {f["key"]: f["value"] for f in item["facts"]} for item in detail.json()["project_brief"]["items"]
    }
    assert stored == {"total_cost": COST, "care": CARE}
    assert "yearly_known" not in stored["total_cost"]
    rules = spec()["tools"]["total_cost"]["facts"]
    assert "ERP" in fact_text("total_cost", "unknown_items", ["external_system_licences"], "bg")
    assert rules["total_known"]["label"]["bg"].endswith("поне")  # a sum of starting prices is a lower bound


def test_an_invented_item_or_a_negative_sum_is_refused(client, on, db):  # noqa: F811
    for change in ({"unknown_items": ["erp for free"]}, {"total_known": -1}, {"horizon": 0}):
        assert _send(client, [_cost_item(**change)]).status_code == 422, change
    assert db.scalar(select(Lead)) is None
