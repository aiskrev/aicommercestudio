"""Project brief, repeat protection and the optional company (docs/PROJECT_BRIEF.md). Synthetic data only."""

from __future__ import annotations

import json
import threading
import uuid
from pathlib import Path

import pytest
from alembic import command
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, select, text

from app import release_gates
from app.assessments.registry import registry
from app.brief.roi import RoiInputs, calculate
from app.brief.spec import fact_text, spec
from app.config import get_settings
from app.main import app
from app.models import AuditLog, Lead
from app.routers import public
from tests.conftest import TEST_DATABASE_URL, alembic_config, lead_payload, recreate_database, valid_token

VECTORS = json.loads((Path(__file__).parent / "fixtures" / "roi.vectors.json").read_text(encoding="utf-8"))
SNAKE = {
    "hourlyCost": "hourly_cost",
    "timeReduction": "time_reduction",
    "reviewMinutes": "review_minutes",
    "exceptionRate": "exception_rate",
    "implementationCost": "implementation_cost",
    "runCost": "run_cost",
    "maintenanceCost": "maintenance_cost",
}
ORDERS = {SNAKE.get(k, k): v for k, v in VECTORS["vectors"][0]["inputs"].items()}
RESULT = calculate(RoiInputs(**ORDERS))


def _facts(values: dict, origin: str = "entered") -> list[dict]:
    return [{"key": key, "origin": origin, "value": value} for key, value in values.items()]


def roi_item(**overrides) -> dict:
    results = {
        "hours_released": round(RESULT.hours_released, 2),
        "realized_savings": round(RESULT.realized_savings, 2),
        "net_monthly": round(RESULT.net_monthly, 2),
        "payback_months": round(RESULT.payback_months, 2),
        "net_horizon": round(RESULT.net_horizon, 2),
    }
    item = {"tool": "roi", "version": spec()["tools"]["roi"]["version"]}
    item["facts"] = _facts(ORDERS) + _facts(results, "calculated")
    return item | overrides


def brief(**overrides) -> dict:
    return {
        "schema_version": "1",
        "locale": "bg",
        "goal": "stop_manual_entry",
        "next_step": "consultation",
        "constraints": ["no_api"],
        "open_questions": ["volume", "cost"],
        "items": [roi_item()],
    } | overrides


@pytest.fixture
def on(monkeypatch):
    monkeypatch.setattr(get_settings(), "project_brief_enabled", True)
    monkeypatch.setattr(get_settings(), "contact_rate_limit", 1000)
    monkeypatch.setattr(get_settings(), "contact_global_rate_limit", 1000)


@pytest.fixture
def notified(monkeypatch) -> list[str]:
    calls: list[str] = []
    monkeypatch.setattr(public, "notify_new_lead", lambda *args: calls.append(args[2]))
    return calls


def _count(db) -> int:
    db.expire_all()
    return db.scalar(select(func.count()).select_from(Lead))


# ------------------------------------------------------------------------------------------- contract


def test_contract_matches_the_assessment_definitions():
    tools = {
        "cloud_maturity": "cloud_platform",
        "devops_maturity": "devops_delivery",
        "observability": "observability_reliability",
        "ecommerce_architecture": "ecommerce_architecture",
        "data_integration": "data_integration",
        "ai_governance": "ai_governance",
        "ai_ops_readiness": "ai_ops_readiness",
        "finops": "finops",
    }
    assert set(tools.values()) == set(registry().keys())
    for tool, key in tools.items():
        definition, item = registry().current(key), spec()["tools"][tool]
        assert item["version"] == definition.version, key
        texts = definition.model_dump(mode="json")["texts"]
        for locale in ("bg", "en"):
            assert item["title"][locale] == texts[locale]["title"]
            for fact, section in (("band", "bands"), ("priorities", "recommendations")):
                expected = {k: v["title"] for k, v in texts[locale][section].items()}
                assert {k: v[locale] for k, v in item["facts"][fact]["options"].items()} == expected, (key, section)


@pytest.mark.parametrize("vector", VECTORS["vectors"], ids=lambda v: v["name"])
def test_roi_port_gives_the_numbers_of_the_site(vector):
    result = calculate(RoiInputs(**{SNAKE.get(k, k): v for k, v in vector["inputs"].items()}))
    expected = vector["expected"]["base"]
    for ours, theirs in {
        "hours_released": "hoursReleased",
        "realized_savings": "realizedSavings",
        "net_monthly": "netMonthly",
        "payback_months": "paybackMonths",
        "net_horizon": "netHorizon",
    }.items():
        want = expected[theirs]
        got = getattr(result, ours)
        assert got is None if want is None else got == pytest.approx(want, abs=1e-6), ours


def test_fact_text_in_both_languages():
    assert fact_text("roi", "net_monthly", 1234.5, "bg") == "1 234,5 €/мес."
    assert fact_text("roi", "net_monthly", 1234.5, "en") == "1,234.5 €/month"
    assert fact_text("roi", "payback_months", None, "en").startswith("not")
    assert "CRM" in fact_text("solution", "integrations", ["crm"], "bg")
    assert fact_text("removed_tool", "removed", "old_key", "bg") == "old_key"


# ------------------------------------------------------------------------------------------- off and mixed versions


def test_off_by_default(client, db):
    token = client.get("/api/public/form-token").json()
    assert token["accepts"] == ["submission_key"] and token["company_required"] is True
    response = client.post("/api/public/leads", json=lead_payload(project_brief=brief()))
    assert response.status_code == 422
    assert [e["field"] for e in response.json()["errors"]] == ["project_brief"]
    assert _count(db) == 0


def test_the_token_says_what_the_server_accepts(client, on, monkeypatch):
    monkeypatch.setattr(get_settings(), "contact_company_optional", True)
    body = client.get("/api/public/form-token").json()
    assert body["accepts"] == ["submission_key", "project_brief"] and body["company_required"] is False


def test_an_older_page_still_works(client, on, db):
    assert client.post("/api/public/leads", json=lead_payload()).status_code == 201
    lead = db.scalar(select(Lead))
    assert lead.project_brief is None and lead.submission_key_hash is None and lead.submission_fingerprint is None
    # Empty in the database too, so that "has results" can be counted there.
    assert db.scalar(select(func.count()).select_from(Lead).where(Lead.project_brief.is_not(None))) == 0


def test_production_refuses_the_brief_until_the_storage_is_disclosed():
    blockers = release_gates.open_blockers(customer_accounts_enabled=False, project_brief_enabled=True)
    assert any(b.startswith("BLOCKER-BRIEF-STORAGE-01") for b in blockers)
    assert not release_gates.open_blockers(customer_accounts_enabled=False)


# ------------------------------------------------------------------------------------------- storing


def test_only_the_approved_content_is_stored_and_shown_to_admins(admin_client, on, db):
    response = admin_client.post("/api/public/leads", json=lead_payload(project_brief=brief()))
    assert response.status_code == 201, response.text
    lead = db.scalar(select(Lead))
    assert lead.project_brief["items"][0]["check"] == "confirmed"
    detail = admin_client.get(f"/api/admin/leads/{lead.id}").json()["project_brief"]
    assert detail["goal"] == "stop_manual_entry" and detail["open_questions"] == ["volume", "cost"]
    shown = {f["key"]: (f["value"], f["origin"]) for f in detail["items"][0]["facts"]}
    assert shown["volume"] == (400, "entered") and shown["net_monthly"] == (85.2, "calculated")
    # The audit entry names the tools, never the numbers.
    entry = db.scalar(select(AuditLog).where(AuditLog.action == "lead.created"))
    assert entry.details["brief_tools"] == ["roi"] and "85.2" not in json.dumps(entry.details)


@pytest.mark.parametrize(
    ("change", "check"),
    [
        (lambda facts: [f | {"value": 9999.0} if f["key"] == "net_monthly" else f for f in facts], "differs"),
        (lambda facts: [f for f in facts if f["key"] != "hourly_cost"], "not_checked"),
        (lambda facts: [f for f in facts if f["origin"] == "entered"], "not_checked"),
        (
            lambda facts: [
                f
                for f in facts
                if f["key"] not in {"hourly_cost", "implementation_cost", "run_cost", "maintenance_cost"}
                and f["key"] not in {"realized_savings", "net_monthly", "payback_months", "net_horizon"}
            ],
            "confirmed",
        ),
    ],
    ids=["changed-result", "hourly-cost-left-out", "inputs-only", "without-amounts"],
)
def test_the_server_recalculates(client, on, db, change, check):
    item = roi_item()
    item["facts"] = change(item["facts"])
    assert client.post("/api/public/leads", json=lead_payload(project_brief=brief(items=[item]))).status_code == 201
    assert db.scalar(select(Lead)).project_brief["items"][0]["check"] == check


def test_an_older_formula_is_kept_with_its_version(admin_client, on, db):
    payload = lead_payload(project_brief=brief(items=[roi_item(version="2025-01.1")]))
    assert admin_client.post("/api/public/leads", json=payload).status_code == 201
    lead = db.scalar(select(Lead))
    item = admin_client.get(f"/api/admin/leads/{lead.id}").json()["project_brief"]["items"][0]
    assert (item["version"], item["check"]) == ("2025-01.1", "other_version")


def test_admins_can_open_old_enquiries_and_briefs_with_removed_keys(admin_client, on, db):
    admin_client.post("/api/public/leads", json=lead_payload())
    admin_client.post("/api/public/leads", json=lead_payload(project_brief=brief()))
    old, new = db.scalars(select(Lead).order_by(Lead.project_brief.is_not(None))).all()
    new.project_brief = new.project_brief | {
        "goal": "retired_goal",
        "items": [
            {
                "tool": "retired_tool",
                "version": "0",
                "check": "not_checked",
                "facts": [{"key": "gone", "origin": "entered", "value": "x"}],
            }
        ],
    }
    db.commit()
    assert admin_client.get(f"/api/admin/leads/{old.id}").json()["project_brief"] is None
    assert admin_client.get(f"/api/admin/leads/{new.id}").json()["project_brief"]["items"][0]["tool"] == "retired_tool"


def _bad(**changes) -> dict:
    return roi_item(**changes)


@pytest.mark.parametrize(
    "payload",
    [
        brief(items=[_bad(tool="unknown")]),
        brief(items=[roi_item(), roi_item()]),
        brief(items=[_bad(facts=_facts({"volume": 0}))]),
        brief(items=[_bad(facts=_facts({"volume": 1.5}))]),
        brief(items=[_bad(facts=_facts({"volume": True}))]),
        brief(items=[_bad(facts=_facts({"volume": "400"}))]),
        brief(items=[_bad(facts=_facts({"volume": None}))]),
        brief(items=[_bad(facts=_facts({"employee": "Иван"}))]),
        brief(items=[_bad(facts=_facts({"volume": 400}, "catalogue"))]),
        brief(items=[_bad(facts=[])]),
        brief(goal="buy_now"),
        brief(goal="Телефонът ми е 0888"),
        brief(constraints=["no_api", "no_api"]),
        brief(schema_version="2"),
        brief(note="свободен текст"),
        {"schema_version": "1", "locale": "bg"},
    ],
)
def test_anything_outside_the_contract_is_refused(client, on, db, payload):
    response = client.post("/api/public/leads", json=lead_payload(project_brief=payload))
    assert response.status_code == 422, response.text
    assert all(e["field"].startswith("project_brief") for e in response.json()["errors"])
    assert _count(db) == 0


def test_the_list_and_the_search_do_not_carry_the_brief(admin_client, on):
    admin_client.post("/api/public/leads", json=lead_payload(project_brief=brief()))
    assert "project_brief" not in admin_client.get("/api/admin/leads").json()["items"][0]
    assert admin_client.get("/api/admin/leads", params={"q": "stop_manual_entry"}).json()["total"] == 0


# ------------------------------------------------------------------------------------------- repeats


def test_a_repeat_returns_the_first_record(client, on, db, notified):
    key = str(uuid.uuid4())
    first = client.post("/api/public/leads", json=lead_payload(submission_key=key, project_brief=brief()))
    # The connection dropped after the record; the retry even carries an expired token.
    again = client.post(
        "/api/public/leads",
        json=lead_payload(submission_key=key, project_brief=brief(), form_token=valid_token(999_999)),
    )
    assert (first.status_code, again.status_code) == (201, 201)
    assert first.json() == again.json()
    assert _count(db) == 1 and notified == [first.json()["reference"]]
    assert db.scalar(select(func.count()).select_from(AuditLog).where(AuditLog.action == "lead.created")) == 1
    lead = db.scalar(select(Lead))
    assert key not in (lead.submission_key_hash, lead.submission_fingerprint)


def test_the_same_operation_with_other_content_is_refused(client, on, db):
    key = str(uuid.uuid4())
    assert client.post("/api/public/leads", json=lead_payload(submission_key=key)).status_code == 201
    changed = client.post(
        "/api/public/leads", json=lead_payload(submission_key=key, message="Съвсем друго описание на проекта ни.")
    )
    assert (changed.status_code, changed.json()["code"]) == (409, "submission_conflict")
    assert _count(db) == 1


def test_two_enquiries_from_one_address_stay_separate(client, on, db, notified):
    for _ in range(2):
        payload = lead_payload(submission_key=str(uuid.uuid4()))
        assert client.post("/api/public/leads", json=payload).status_code == 201
    assert client.post("/api/public/leads", json=lead_payload()).status_code == 201
    assert _count(db) == 3 and len(notified) == 3


def test_two_copies_at_the_same_moment_create_one_record(client, on, db, notified):
    payload = lead_payload(submission_key=str(uuid.uuid4()), project_brief=brief())
    barrier, answers = threading.Barrier(4), []

    def send() -> None:
        with TestClient(app) as other:
            barrier.wait()
            answers.append(other.post("/api/public/leads", json=payload))

    threads = [threading.Thread(target=send) for _ in range(4)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join()
    assert [a.status_code for a in answers] == [201] * 4, [a.text for a in answers]
    assert len({a.json()["reference"] for a in answers}) == 1
    assert _count(db) == 1 and len(notified) == 1


# ------------------------------------------------------------------------------------------- company


def test_company_is_required_by_default(client, db):
    payload = lead_payload()
    del payload["company"]
    response = client.post("/api/public/leads", json=payload)
    assert [e["field"] for e in response.json()["errors"]] == ["company"]


def test_a_consultation_without_a_company(admin_client, on, db, monkeypatch):
    monkeypatch.setattr(get_settings(), "contact_company_optional", True)
    payload = lead_payload(company="  ")
    assert admin_client.post("/api/public/leads", json=payload).status_code == 201
    lead = db.scalar(select(Lead))
    assert lead.company is None and lead.marketing_consent is False and lead.marketing_consent_at is None
    assert admin_client.get(f"/api/admin/leads/{lead.id}").json()["company"] is None
    assert admin_client.get("/api/admin/leads", params={"q": "Тест"}).json()["items"][0]["company"] is None
    quote = lead_payload(platform="shopify", budget_range="undecided", timeline="flexible")
    del quote["company"]
    response = admin_client.post("/api/public/quote-requests", json=quote)
    assert "company" in {e["field"] for e in response.json()["errors"]}


# ------------------------------------------------------------------------------------------- migration


def test_migration_0033_on_a_populated_database():
    name = "acs_migration_brief"
    url = TEST_DATABASE_URL.rsplit("/", 1)[0] + f"/{name}"
    recreate_database(name)
    cfg = alembic_config(url)
    command.upgrade(cfg, "0032")
    engine = create_engine(url)
    insert = text(
        "INSERT INTO leads (id, service, submitted_service, name, company, email, message, status, source, "
        "privacy_acknowledged_at, privacy_notice_version, marketing_consent, created_at, updated_at) VALUES "
        "(gen_random_uuid(), 'seo', 'seo', 'Тест', :company, 'a@example.com', 'Съобщение', 'NEW', "
        "'website_contact_form', now(), 'v', false, now(), now())"
    )
    rows = text("SELECT id, name, company, email, message, status FROM leads ORDER BY id")
    try:
        with engine.begin() as conn:
            conn.execute(insert, [{"company": "Фирма А"}, {"company": "Фирма Б"}])
            before = conn.execute(rows).all()
        command.upgrade(cfg, "0033")
        with engine.begin() as conn:
            assert conn.execute(rows).all() == before
            # The previous API version keeps writing rows without the new columns.
            conn.execute(insert, {"company": "Фирма В"})
            conn.execute(insert, {"company": None})
        with pytest.raises(RuntimeError, match="no company"):
            command.downgrade(cfg, "0032")
        with engine.begin() as conn:
            conn.execute(text("DELETE FROM leads WHERE company IS NULL"))
        command.downgrade(cfg, "0032")
        command.upgrade(cfg, "0033")
        with engine.begin() as conn:
            assert conn.execute(text("SELECT count(*) FROM leads")).scalar_one() == 3
    finally:
        engine.dispose()
