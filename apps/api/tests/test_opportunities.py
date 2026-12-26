"""Engineering opportunity workflow: opportunity record, proposal/SOW drafts, versions, human approval."""

from __future__ import annotations

import json
import uuid
from datetime import timedelta

import pytest
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfbase.pdfmetrics import stringWidth
from sqlalchemy import func, select, text
from sqlalchemy.exc import DBAPIError

from app.config import get_settings
from app.models import AuditLog, Lead, WorkshopKey, utcnow
from app.opportunities import documents, drafts
from app.opportunities.models import LeadOpportunity, LeadProposal, LeadProposalVersion, ProposalKind
from app.opportunities.schemas import SECTIONS, ProposalContent
from app.reports.document import ReportDocument, ReportTooLarge
from app.reports.pdf import render_pdf
from app.services import leads
from app.workshops import workshop_titles
from tests import pdf_text
from tests.test_catalogue_api import staff_client

COMPLETE = {
    "scope": "Two-day agent architecture workshop for the order-handling process.",
    "deliverables": ["Agent and tool diagram", "Permission matrix"],
    "assumptions": ["The process owner takes part in both sessions."],
    "exclusions": ["Development of the agents."],
    "dependencies": ["Read access to the order API documentation."],
    "responsibilities": [{"party": "client", "item": "Names the participants."}],
    "acceptance_criteria": ["The client confirms the written summary."],
    "milestones": [{"title": "Session 1", "description": "Process and roles", "indicative_timing": "to be agreed"}],
    "risks": [{"risk": "Key people unavailable", "mitigation": "Agree dates early"}],
    "commercial": {
        "pricing_basis": "Written by a person after the call.",
        "payment_terms": "Per contract.",
        "validity": "30 days",
        "notes": "",
    },
}


def _lead_id(admin_client) -> str:
    return admin_client.get("/api/admin/leads").json()["items"][0]["id"]


@pytest.fixture
def lead(admin_client, make_lead) -> str:
    make_lead(service="ai_agents", workshop="agent_architecture")
    return _lead_id(admin_client)


def _opportunity(**overrides) -> dict:
    body = {
        "expected_revision": 0,
        "service_domain": "ai_agents_automation",
        "problem_summary": "Orders are copied by hand between the shop and the ERP.",
        "scope_summary": "Order intake and status updates.",
        "discovery_status": "scheduled",
        "qualification_status": "qualified",
        "qualification_rationale": "Clear process owner and a documented API.",
        "technical_constraints": "On-premise ERP, read-only API.",
        "stakeholders": [{"name": "Мария Иванова", "role": "Operations lead", "provided_in": "call"}],
        "stakeholders_confirmed": True,
        "next_action": "Send the workshop agenda draft for review",
        "next_action_due": "2026-11-20",
        "recommended_workshop": "agent_architecture",
        "recommendation_rationale": "The use case is chosen; the architecture is not.",
    }
    body.update(overrides)
    return body


# --------------------------------------------------------------------------- catalogue keys


def test_workshop_keys_match_the_shared_catalogue_file():
    assert sorted(workshop_titles()) == sorted(k.value for k in WorkshopKey)
    assert all(set(titles) == {"bg", "en"} for titles in workshop_titles().values())


def test_public_enquiry_records_the_workshop_and_rejects_unknown_keys(client, admin_client, make_lead):
    from tests.conftest import lead_payload

    make_lead(workshop="kubernetes_review")
    detail = admin_client.get(f"/api/admin/leads/{_lead_id(admin_client)}").json()
    assert detail["workshop_key"] == "kubernetes_review"
    bad = client.post("/api/public/leads", json=lead_payload(workshop="free_pizza", email="other@example.com"))
    assert bad.status_code == 422


# --------------------------------------------------------------------------- opportunity record


def test_opportunity_defaults_show_source_and_prefill_the_workshop(admin_client, lead):
    out = admin_client.get(f"/api/admin/leads/{lead}/opportunity").json()
    assert out["exists"] is False and out["revision"] == 0
    assert out["source"]["workshop_key"] == "agent_architecture"
    assert out["source"]["source"] == "website_contact_form"
    assert out["recommended_workshop"] == "agent_architecture"
    assert out["qualification_status"] == "unassessed"


def test_opportunity_save_update_and_stale_revision(admin_client, lead, db):
    created = admin_client.put(f"/api/admin/leads/{lead}/opportunity", json=_opportunity())
    assert created.status_code == 200, created.text
    body = created.json()
    assert body["exists"] and body["revision"] == 1
    assert body["stakeholders"][0]["provided_in"] == "call"
    assert body["updated_by"]

    stale = admin_client.put(f"/api/admin/leads/{lead}/opportunity", json=_opportunity(expected_revision=0))
    assert stale.status_code == 409 and stale.json()["code"] == "opportunity_stale"

    updated = admin_client.put(
        f"/api/admin/leads/{lead}/opportunity", json=_opportunity(expected_revision=1, discovery_status="completed")
    ).json()
    assert updated["revision"] == 2 and updated["discovery_status"] == "completed"

    entries = db.scalars(
        select(AuditLog).where(AuditLog.action == "opportunity.saved").order_by(AuditLog.created_at)
    ).all()
    assert len(entries) == 2
    assert entries[1].details["fields"] == ["discovery_status"]
    # Field names only: neither the stakeholder's name nor the free text reach the audit log.
    logged = json.dumps([e.details for e in entries], ensure_ascii=False)
    assert "Мария" not in logged and "ERP" not in logged


@pytest.mark.parametrize(
    ("overrides", "code"),
    [
        ({"qualification_rationale": None}, "rationale_required"),
        ({"qualification_status": "not_qualified", "qualification_rationale": " "}, "rationale_required"),
        ({"stakeholders_confirmed": False}, "stakeholders_unconfirmed"),
        ({"recommendation_rationale": None}, "recommendation_rationale"),
        ({"stakeholders": [{"name": "X", "role": "Y", "provided_in": "guessed"}]}, None),
        ({"service_domain": "space_travel"}, None),
        ({"recommended_assessment": "horoscope"}, None),
        ({"problem_summary": "<script>alert(1)</script>"}, None),
        ({"notes": "token sk-ant-abcdefghijklmnopqrstuvwxyz"}, None),
        ({"stakeholders": [{"name": "A", "role": "B", "provided_in": "call"}] * 13}, None),
        ({"unknown": 1}, None),
    ],
)
def test_opportunity_validation(admin_client, lead, overrides, code):
    response = admin_client.put(f"/api/admin/leads/{lead}/opportunity", json=_opportunity(**overrides))
    assert response.status_code == 422, response.text
    if code:
        assert code in response.text


def test_opportunity_never_touches_consents_or_lead_status(admin_client, lead, db):
    admin_client.put(f"/api/admin/leads/{lead}/opportunity", json=_opportunity())
    row = db.get(Lead, __import__("uuid").UUID(lead))
    assert row.marketing_consent is False and row.status == "NEW"


def test_linked_records_include_saved_assessments(admin_client, lead, db):
    db.execute(
        text(
            "INSERT INTO assessment_results (id, created_at, expires_at, token_hash, assessment_key,"
            " definition_version, algorithm, locale, fingerprint, answers, result, lead_id)"
            " VALUES (gen_random_uuid(), now(), now() + interval '1 day', repeat('a', 64), 'cloud_maturity',"
            " '1.0.0', 'weighted-mean/1', 'en', 'abc', '{}', '{}', :lead)"
        ),
        {"lead": lead},
    )
    db.commit()
    linked = admin_client.get(f"/api/admin/leads/{lead}/opportunity").json()["source"]["linked"]
    assert [(x["kind"], x["detail"]) for x in linked] == [("assessment_result", "cloud_maturity")]


# --------------------------------------------------------------------------- access


@pytest.mark.parametrize("role", ["editor", "viewer"])
def test_only_admins_reach_the_workflow(db, admin_client, lead, role):
    other = staff_client(db, f"opp.{role}@example.com", role)
    assert other.get(f"/api/admin/leads/{lead}/opportunity").status_code == 403
    assert other.put(f"/api/admin/leads/{lead}/opportunity", json=_opportunity()).status_code == 403
    assert other.get(f"/api/admin/leads/{lead}/proposals").status_code == 403
    assert other.post(f"/api/admin/leads/{lead}/proposals", json={"kind": "sow", "title": "X"}).status_code == 403


def test_anonymous_and_csrf_are_refused(client, admin_client, lead):
    from fastapi.testclient import TestClient

    from app.main import app

    assert TestClient(app).get(f"/api/admin/leads/{lead}/opportunity").status_code == 401
    token = admin_client.headers.pop("X-CSRF-Token")
    assert admin_client.put(f"/api/admin/leads/{lead}/opportunity", json=_opportunity()).status_code == 403
    admin_client.headers["X-CSRF-Token"] = token


def test_unknown_lead_and_cross_lead_proposal_are_404(admin_client, make_lead, lead):
    missing = "00000000-0000-0000-0000-000000000000"
    assert admin_client.get(f"/api/admin/leads/{missing}/opportunity").status_code == 404
    proposal = admin_client.post(f"/api/admin/leads/{lead}/proposals", json={"kind": "proposal", "title": "A"}).json()
    make_lead(email="second@example.com")
    second = _lead_id(admin_client)
    assert second != lead
    assert admin_client.get(f"/api/admin/leads/{second}/proposals/{proposal['id']}").status_code == 404


# --------------------------------------------------------------------------- drafts


def test_generated_draft_uses_the_record_and_leaves_commercial_terms_to_a_person(admin_client, lead):
    admin_client.put(f"/api/admin/leads/{lead}/opportunity", json=_opportunity())
    response = admin_client.post(
        f"/api/admin/leads/{lead}/proposals", json={"kind": "sow", "title": "SOW draft", "generate": True}
    )
    assert response.status_code == 201, response.text
    p = response.json()
    latest = p["latest"]
    assert p["status"] == "draft" and latest["origin"] == "generated_draft" and latest["number"] == 1
    content = latest["content"]
    assert "Order intake" in content["scope"] and "read-only API" in content["scope"]
    assert any("Работна среща за архитектура на AI агенти" in a for a in content["assumptions"])  # BG lead
    assert set(content["commercial"].values()) == {drafts.PLACEHOLDER["bg"]}
    # No prices, staffing, guarantees or signatures are generated.
    blob = json.dumps(content, ensure_ascii=False)
    for pattern in (drafts._PRICE_RE, drafts._STAFFING_RE, drafts._GUARANTEE_RE, drafts._SIGNATURE_RE):
        assert not pattern.search(blob), pattern.pattern
    codes = {(f["code"], f["blocking"]) for f in latest["findings"]}
    assert ("commercial_placeholder", True) in codes and ("unfilled_placeholder", True) in codes


def test_generated_draft_follows_the_lead_language(admin_client, make_lead):
    make_lead(locale="en", email="english@example.com")
    lead = _lead_id(admin_client)
    p = admin_client.post(
        f"/api/admin/leads/{lead}/proposals", json={"kind": "proposal", "title": "P", "generate": True}
    ).json()
    assert set(p["latest"]["content"]["commercial"].values()) == {drafts.PLACEHOLDER["en"]}
    assert p["latest"]["content"]["scope"].startswith("[Describe the scope")


def test_review_flags_wording_a_person_must_check():
    content = ProposalContent.model_validate(
        {
            **COMPLETE,
            "scope": "We guarantee a 40% faster process with 3 engineers for €12 000.",
            "assumptions": ["The signed agreement is attached."],
        }
    )
    codes = {(f["code"], f["section"]) for f in (x.model_dump() for x in drafts.review(content))}
    assert {("guarantee_wording", "scope"), ("price_outside_commercial", "scope"), ("staffing_claim", "scope")} <= codes
    assert ("signature_wording", "assumptions") in codes
    assert not any(f.blocking for f in drafts.review(content))
    assert drafts.review(ProposalContent.model_validate(COMPLETE)) == []


def test_content_is_bounded_and_plain_text(admin_client, lead):
    for content in (
        {**COMPLETE, "scope": "<b>bold</b>"},
        {**COMPLETE, "deliverables": ["x"] * 41},
        {**COMPLETE, "responsibilities": [{"party": "everyone", "item": "x"}]},
        {**COMPLETE, "commercial": {"pricing_basis": "x", "price": 100}},
        {**COMPLETE, "extra": "x"},
    ):
        response = admin_client.post(
            f"/api/admin/leads/{lead}/proposals", json={"kind": "sow", "title": "T", "content": content}
        )
        assert response.status_code == 422, content
    both = admin_client.post(
        f"/api/admin/leads/{lead}/proposals", json={"kind": "sow", "title": "T", "generate": True, "content": COMPLETE}
    )
    assert both.status_code == 422


# --------------------------------------------------------------------------- versions and approval


def _create(admin_client, lead, **body):
    response = admin_client.post(f"/api/admin/leads/{lead}/proposals", json={"kind": "proposal", "title": "P", **body})
    assert response.status_code == 201, response.text
    return response.json()


def _move(admin_client, lead, p, action, **body):
    return admin_client.post(
        f"/api/admin/leads/{lead}/proposals/{p['id']}/transition",
        json={"action": action, "expected_revision": p["revision"], **body},
    )


def _version(admin_client, lead, p, content, note="Completed by a person"):
    return admin_client.post(
        f"/api/admin/leads/{lead}/proposals/{p['id']}/versions",
        json={"expected_revision": p["revision"], "content": content, "change_note": note},
    )


def test_full_flow_draft_to_approval_with_history(admin_client, lead, db):
    p = _create(admin_client, lead, generate=True)
    # An incomplete draft cannot be approved.
    p = _move(admin_client, lead, p, "submit").json()
    assert p["status"] == "in_review"
    refused = _move(admin_client, lead, p, "approve")
    assert refused.status_code == 422 and refused.json()["code"] == "proposal_incomplete"
    # Versions cannot be added while in review; reopen first.
    assert _version(admin_client, lead, p, COMPLETE).status_code == 409
    p = _move(admin_client, lead, p, "reopen").json()
    p = _version(admin_client, lead, p, COMPLETE).json()
    assert p["current_version"] == 2 and p["latest"]["origin"] == "human" and p["latest"]["findings"] == []
    assert p["versions"][1]["changed_sections"]  # what the person changed
    p = _move(admin_client, lead, p, "submit").json()
    p = _move(admin_client, lead, p, "approve", note="Checked commercial terms").json()
    assert p["status"] == "approved" and p["approved_version"] == 2 and p["decided_by"]
    # Approved is closed: no new version, no further transition.
    assert _version(admin_client, lead, p, COMPLETE).status_code == 409
    assert _move(admin_client, lead, p, "withdraw", note="x").status_code == 409
    # Both versions stay readable, unchanged.
    first = admin_client.get(f"/api/admin/leads/{lead}/proposals/{p['id']}/versions/1").json()
    assert first["origin"] == "generated_draft"
    assert admin_client.get(f"/api/admin/leads/{lead}/proposals/{p['id']}/versions/9").status_code == 404
    actions = [
        a
        for (a,) in db.execute(
            select(AuditLog.action).where(AuditLog.action.like("proposal.%")).order_by(AuditLog.created_at)
        )
    ]
    assert actions == [
        "proposal.created",
        "proposal.submit",
        "proposal.reopen",
        "proposal.version_added",
        "proposal.submit",
        "proposal.approve",
    ]


def test_warnings_must_be_acknowledged_and_reject_needs_a_note(admin_client, lead):
    p = _create(admin_client, lead, content={**COMPLETE, "scope": "We guarantee delivery."})
    p = _move(admin_client, lead, p, "submit").json()
    unack = _move(admin_client, lead, p, "approve")
    assert unack.status_code == 422 and unack.json()["code"] == "warnings_unacknowledged"
    assert _move(admin_client, lead, p, "reject").status_code == 422
    p = _move(admin_client, lead, p, "reject", note="Remove the guarantee").json()
    assert p["status"] == "rejected" and p["decision_note"] == "Remove the guarantee"
    p = _version(admin_client, lead, p, COMPLETE).json()
    assert p["status"] == "draft"
    p = _move(admin_client, lead, p, "submit").json()
    p = _move(admin_client, lead, {**p}, "approve", acknowledge_warnings=True).json()
    assert p["status"] == "approved"


def test_stale_revision_and_disallowed_transitions(admin_client, lead):
    p = _create(admin_client, lead, content=COMPLETE)
    assert _move(admin_client, lead, {**p, "revision": 99}, "submit").status_code == 409
    assert _move(admin_client, lead, p, "approve").status_code == 409  # draft cannot be approved directly
    assert _move(admin_client, lead, p, "sign").status_code == 422  # no such action exists
    w = _move(admin_client, lead, p, "withdraw", note="Client paused").json()
    assert w["status"] == "withdrawn"
    assert _move(admin_client, lead, w, "submit").status_code == 409


def test_versions_are_append_only_in_the_database(admin_client, lead, db):
    _create(admin_client, lead, content=COMPLETE)
    with pytest.raises(DBAPIError, match="append-only"):
        db.execute(text("UPDATE lead_proposal_versions SET content = '{}'::jsonb"))
    db.rollback()


def test_erasure_and_retention_remove_opportunity_data(admin_client, lead, db):
    admin_client.put(f"/api/admin/leads/{lead}/opportunity", json=_opportunity())
    _create(admin_client, lead, generate=True)
    row = db.get(Lead, __import__("uuid").UUID(lead))
    row.updated_at = utcnow() - timedelta(days=800)
    db.commit()
    assert leads.purge_expired(db, lead_retention_days=730, audit_retention_days=1095).leads_deleted == 1
    for model in (LeadOpportunity, LeadProposal, LeadProposalVersion):
        assert db.scalar(select(func.count()).select_from(model)) == 0


def test_runtime_role_cannot_read_lead_tables(db):
    db.execute(text("SET LOCAL ROLE acs_app_runtime"))
    for table in ("leads", "lead_opportunities", "lead_proposals", "lead_proposal_versions", "lead_notes"):
        with pytest.raises(DBAPIError, match="permission denied"):
            db.execute(text(f"SELECT 1 FROM {table}"))  # noqa: S608 - fixed table names
        db.rollback()
        db.execute(text("SET LOCAL ROLE acs_app_runtime"))
    db.rollback()


# --------------------------------------------------------------------------- the full draft, notes, differences


@pytest.fixture
def documents_on(monkeypatch):
    monkeypatch.setattr(get_settings(), "proposal_documents_enabled", True)


def _briefed(**fields) -> Lead:
    """An enquiry with a project brief: entered numbers, calculated results and an estimate."""
    from tests.test_project_brief import roi_item

    stored = {
        "schema_version": "1",
        "locale": "bg",
        "goal": "stop_manual_entry",
        "constraints": ["no_api"],
        "open_questions": ["volume", "approval"],
        "items": [{**roi_item(), "check": "confirmed"}],
    }
    base = {
        "locale": "bg",
        "service": "automation",
        "inquiry_type": "quote",
        "platform": "shopify",
        "timeline": "within_3_months",
        "budget_range": "2500_10000",
        "website_url": "https://example.com",
        "project_brief": stored,
    }
    return Lead(**{**base, **fields})


def test_a_draft_uses_only_what_the_client_sent_and_shows_what_is_missing():
    lead = _briefed()
    content = drafts.generate(lead, None, ProposalKind.SOW, client_sections=True)
    data = content.sections()
    assert set(data) == set(SECTIONS) and all(data[name] for name in SECTIONS), "an empty section in a first draft"
    assert "Край на ръчното прехвърляне" in data["need"]
    facts = "\n".join(data["facts"])
    for words in ("Платформа: Shopify", "https://example.com", "до 3 месеца", "няма API", "Задачи на месец"):
        assert words in facts, words
    assert "Не е потвърден график" in facts  # a wish is not an agreed date
    assert any("обем" in question for question in data["questions"])
    # No amount and no result of a calculation reaches the client's text: they are staff notes, marked as such.
    blob = json.dumps(data, ensure_ascii=False)
    assert "€" not in blob and "спестявания" not in blob and "2 500" not in blob
    notes = drafts.staff_notes(lead)
    assert "2 500 – 10 000 €" in notes and "изчислено" in notes and "не са обещание" in notes
    # What nobody knows yet is a bracketed hint that blocks approval; the money and the dates always are.
    findings = {(f.code, f.section, f.blocking) for f in drafts.review(content)}
    assert ("commercial_placeholder", "commercial", True) in findings
    assert ("open_questions", "questions", False) in findings
    assert {"support", "deliverables", "milestones", "commercial"} <= set(drafts.missing_sections(content))
    assert all("[" in row["indicative_timing"] for row in data["milestones"])


def test_an_empty_enquiry_gives_hints_and_not_inventions():
    lead = Lead(locale="en", service="other", inquiry_type="contact")
    data = drafts.generate(lead, None, ProposalKind.PROPOSAL, client_sections=True).sections()
    for section in ("need", "facts", "support"):
        assert "[" in json.dumps(data[section]), section
    assert drafts.staff_notes(lead) == ""
    assert not drafts._PRICE_RE.search(json.dumps(data)) and not drafts._GUARANTEE_RE.search(json.dumps(data))


@pytest.mark.parametrize("client_sections", [True, False])
@pytest.mark.parametrize("locale", ["bg", "en"])
def test_the_longest_texts_of_the_record_still_fit_in_a_draft(client_sections, locale):
    words = ("поръчка " * 500).strip()
    long = {name: f"{words} "[:3999] + "." for name in ("problem_summary", "scope_summary", "technical_constraints")}
    assert {len(value) for value in long.values()} == {4000}  # what the form accepts
    lead, record = _briefed(locale=locale), LeadOpportunity(**long)
    data = drafts.generate(lead, record, ProposalKind.SOW, client_sections=client_sections).sections()
    label = {"bg": "Проблем, описан от клиента: ", "en": "Problem as described by the client: "}[locale]
    parts = data["scope"].split("\n\n") + data["need"].split("\n\n") * client_sections
    assert sum(part.startswith(label) for part in parts) == 1
    assert len(data["scope"]) <= 4000 and len(data["need"]) <= 4000
    # Cut between words and marked; the short goal beside a long problem is left whole.
    cut = [part for part in parts if part.endswith("…")]
    assert len(cut) == 3 and all(part.endswith("поръчка…") for part in cut)
    if client_sections:
        assert len(data["need"]) > 3900 and data["need"].endswith(".")


def test_a_text_that_fits_is_not_touched_and_one_long_word_is_cut_at_the_limit():
    assert drafts._shorten("два думи", 8) == "два думи"
    assert drafts._shorten("една две три", 8) == "една…"
    assert drafts._shorten("една две, три", 10) == "една две…"
    assert drafts._shorten("https://example.com/" + "a" * 300, 200) == "https://example.com/" + "a" * 179 + "…"
    assert drafts._paragraphs(["къс", "б " * 40], 30) == "къс\n\n" + "б " * 11 + "б…"


def test_the_notes_are_never_cut_in_silence():
    from tests.test_project_brief import roi_item

    lead = _briefed()
    lead.project_brief = {"items": [{**roi_item(), "check": "confirmed"}] * 12}
    notes = drafts.staff_notes(lead)
    assert len(notes) <= drafts.NOTES_LIMIT and "има в запитването" in notes.splitlines()[-1]


def test_a_removed_tool_or_fact_stays_with_the_staff():
    old = {
        "items": [
            {"tool": "old_tool", "version": "0", "facts": [{"key": "old_price", "origin": "entered", "value": 900}]}
        ]
    }
    lead = _briefed(project_brief=old)
    assert "old_price" not in json.dumps(drafts.generate(lead, None, ProposalKind.SOW, client_sections=True).sections())
    assert "old_price = 900" in drafts.staff_notes(lead)


def test_the_newer_sections_are_off_by_default_and_leave_no_trace(admin_client, lead, db):
    p = _create(admin_client, lead, generate=True)
    stored = db.scalar(select(LeadProposalVersion))
    assert set(stored.content) == set(COMPLETE) and stored.internal_notes is None  # an earlier release can read it
    for body in ({**COMPLETE, "need": "x"}, {**COMPLETE, "questions": ["x"]}):
        refused = _version(admin_client, lead, p, body)
        assert refused.status_code == 409 and refused.json()["code"] == "sections_disabled"
    refused = admin_client.post(
        f"/api/admin/leads/{lead}/proposals",
        json={"kind": "sow", "title": "T", "content": COMPLETE, "internal_notes": "x"},
    )
    assert refused.json()["code"] == "sections_disabled"
    base = f"/api/admin/leads/{lead}/proposals/{p['id']}"
    assert admin_client.post(f"{base}/revise", json={"expected_revision": 1}).status_code == 404
    assert admin_client.get(f"{base}/document").status_code == 404


def test_versions_stored_before_the_newer_sections_open_and_compare(admin_client, lead, db):
    """A version written by an earlier release has none of the newer keys: it opens, and nothing counts as changed."""
    p = _create(admin_client, lead, content=COMPLETE)
    p = _version(admin_client, lead, p, {**COMPLETE, "scope": "Другo"}).json()
    assert p["versions"][1]["changed_sections"] == ["scope"]
    assert "need" not in p["versions"][0]["changed_sections"]
    assert p["latest"]["missing_sections"] == ["need", "facts", "support"]
    diff = admin_client.get(f"/api/admin/leads/{lead}/proposals/{p['id']}/diff", params={"from": 1, "to": 2}).json()
    assert [(c["group"], c["section"]) for c in diff["changes"]] == [("scope", "scope")]


def test_the_difference_tells_scope_price_and_dates_apart():
    after = {
        **COMPLETE,
        "deliverables": ["Permission matrix", "Test plan"],
        "acceptance_criteria": COMPLETE["acceptance_criteria"],
        "responsibilities": [{"party": "provider", "item": "Names the participants."}],
        "milestones": [{**COMPLETE["milestones"][0], "indicative_timing": "March"}],
        "commercial": {**COMPLETE["commercial"], "pricing_basis": "Another price.", "validity": "10 days"},
        "need": "Fewer errors",
    }
    changes = drafts.differences(
        ProposalContent.model_validate(COMPLETE), ProposalContent.model_validate(after), "", "Discount agreed by phone"
    )
    found = {(c.group, c.section, c.field) for c in changes}
    assert found == {
        ("price", "commercial", "pricing_basis"),
        ("date", "commercial", "validity"),
        ("date", "milestones", "indicative_timing"),
        ("scope", "need", None),
        ("scope", "deliverables", None),
        ("scope", "responsibilities", None),
        ("internal", "internal_notes", None),
    }
    assert [c.group for c in changes][0] == "price"
    deliverables = next(c for c in changes if c.section == "deliverables")
    assert [i.text for i in deliverables.added] == ["Test plan"]
    assert [i.text for i in deliverables.removed] == ["Agent and tool diagram"]
    timing = next(c for c in changes if c.section == "milestones")
    assert (timing.added[0].label, timing.added[0].text) == ("Session 1", "March")
    moved = drafts.differences(
        ProposalContent.model_validate(COMPLETE),
        ProposalContent.model_validate({**COMPLETE, "deliverables": COMPLETE["deliverables"][::-1]}),
    )
    assert [(c.section, c.reordered, c.added, c.removed) for c in moved] == [("deliverables", True, [], [])]
    same = ProposalContent.model_validate(COMPLETE)
    assert drafts.differences(same, same) == []


def _approved(admin_client, lead, **body) -> dict:
    p = _create(admin_client, lead, content=COMPLETE, **body)
    p = _move(admin_client, lead, p, "submit").json()
    p = _move(admin_client, lead, p, "approve", note="Checked").json()
    assert p["status"] == "approved", p
    return p


def test_a_new_version_leaves_the_approved_one_untouched(admin_client, lead, db, documents_on):
    p = _approved(admin_client, lead, internal_notes="Отстъпка по телефона")
    base = f"/api/admin/leads/{lead}/proposals"
    stale = admin_client.post(f"{base}/{p['id']}/revise", json={"expected_revision": 1})
    assert stale.status_code == 409 and stale.json()["code"] == "opportunity_stale"
    before = db.execute(text("SELECT * FROM lead_proposal_versions")).mappings().one()
    created = admin_client.post(f"{base}/{p['id']}/revise", json={"expected_revision": p["revision"]})
    assert created.status_code == 201, created.text
    new = created.json()
    # A draft that starts from the approved text and continues its numbers, so the client never sees "version 1" twice.
    assert new["status"] == "draft" and new["supersedes_id"] == p["id"] and new["current_version"] == 2
    assert new["latest"]["content"] == p["latest"]["content"]
    assert new["latest"]["internal_notes"] == "Отстъпка по телефона"
    again = admin_client.post(f"{base}/{p['id']}/revise", json={"expected_revision": p["revision"]})
    assert again.status_code == 409 and again.json()["code"] == "revision_exists"
    draft_only = admin_client.post(f"{base}/{new['id']}/revise", json={"expected_revision": 1})
    assert draft_only.json()["code"] == "proposal_not_approved"

    changed = {**COMPLETE, "commercial": {**COMPLETE["commercial"], "pricing_basis": "New price"}}
    new = _version(admin_client, lead, new, changed).json()
    assert new["latest"]["internal_notes"] == "Отстъпка по телефона"  # not sent, so kept
    # The comparison reaches back to the approved version of the earlier proposal.
    diff = admin_client.get(f"{base}/{new['id']}/diff", params={"from": 1, "to": 3}).json()
    assert [(c["group"], c["field"], c["after"]) for c in diff["changes"]] == [("price", "pricing_basis", "New price")]
    assert admin_client.get(f"{base}/{new['id']}/diff", params={"from": 1, "to": 9}).status_code == 404

    db.expire_all()
    after = (
        db.execute(text("SELECT * FROM lead_proposal_versions WHERE proposal_id = :p"), {"p": p["id"]}).mappings().one()
    )
    assert dict(before) == dict(after)
    assert _version(admin_client, lead, p, COMPLETE).json()["code"] == "proposal_closed"
    # Approving the new one needs the same human steps; then the earlier one is no longer the place to continue from.
    new = _move(admin_client, lead, new, "submit").json()
    new = _move(admin_client, lead, new, "approve", note="Checked").json()
    assert new["status"] == "approved" and new["approved_version"] == 3
    late = admin_client.post(f"{base}/{p['id']}/revise", json={"expected_revision": p["revision"]})
    assert late.status_code == 409 and late.json()["code"] == "revision_newer"


def test_staff_notes_are_append_only_too(admin_client, lead, db, documents_on):
    _create(admin_client, lead, content=COMPLETE, internal_notes="Само за екипа")
    with pytest.raises(DBAPIError, match="append-only"):
        db.execute(text("UPDATE lead_proposal_versions SET internal_notes = 'x'"))
    db.rollback()


# --------------------------------------------------------------------------- documents

SECRETS = {
    "internal_notes": "ВЪТРЕШНО-бележка",
    "change_note": "ВЪТРЕШНО-промяна",
    "decision_note": "ВЪТРЕШНО-решение",
    "opportunity": "ВЪТРЕШНО-възможност",
    "lead_note": "ВЪТРЕШНО-коментар",
}


def test_the_clients_document_has_no_internal_text(admin_client, lead, db, admin_user, documents_on):
    saved = admin_client.put(f"/api/admin/leads/{lead}/opportunity", json=_opportunity(notes=SECRETS["opportunity"]))
    assert saved.status_code == 200, saved.text
    admin_client.post(f"/api/admin/leads/{lead}/notes", json={"body": SECRETS["lead_note"]})
    p = _create(admin_client, lead, generate=True)
    done = admin_client.post(
        f"/api/admin/leads/{lead}/proposals/{p['id']}/versions",
        json={
            "expected_revision": p["revision"],
            "content": COMPLETE,
            "change_note": SECRETS["change_note"],
            "internal_notes": SECRETS["internal_notes"],
        },
    ).json()
    done = _move(admin_client, lead, done, "submit").json()
    done = _move(admin_client, lead, done, "approve", note=SECRETS["decision_note"]).json()
    base = f"/api/admin/leads/{lead}/proposals/{p['id']}/document"
    for locale, heading in (("bg", "Обхват"), ("en", "Scope")):
        response = admin_client.get(base, params={"locale": locale})
        assert response.status_code == 200, response.text
        assert response.headers["content-type"] == "application/pdf"
        assert (
            response.headers["cache-control"] == "no-store" and "attachment" in response.headers["content-disposition"]
        )
        words = pdf_text.text(response.content)
        assert heading in words and COMPLETE["scope"] in words
        for secret in (*SECRETS.values(), "ВЪТРЕШНО", admin_user.full_name, "admin.test@example.com"):
            assert secret not in words, secret
    internal = pdf_text.text(admin_client.get(base, params={"audience": "internal"}).content)
    assert SECRETS["internal_notes"] in internal and "Само за екипа" in internal
    # The project copies `content`: staff notes are not in it either.
    assert SECRETS["internal_notes"] not in json.dumps(done["latest"]["content"], ensure_ascii=False)
    entries = db.scalars(select(AuditLog).where(AuditLog.action == "proposal.document_downloaded")).all()
    assert len(entries) == 3 and "ВЪТРЕШНО" not in json.dumps([e.details for e in entries], ensure_ascii=False)


def test_a_draft_document_says_that_it_is_one(admin_client, lead, documents_on):
    p = _create(admin_client, lead, generate=True)
    url = f"/api/admin/leads/{lead}/proposals/{p['id']}/document"
    words = pdf_text.text(admin_client.get(url).content)
    assert "Работен вариант: не е одобрен" in words
    assert admin_client.get(url, params={"version": 9}).status_code == 404
    assert admin_client.get(url, params={"audience": "public"}).status_code == 422


def _document(content: dict, locale: str = "bg", title: str = "Оферта") -> ReportDocument:
    lead = Lead(name="Мария Иванова", company="Примерна фирма ООД", locale=locale)
    now = utcnow()
    version = LeadProposalVersion(number=1, content=content, created_at=now)
    proposal = LeadProposal(
        id=uuid.uuid4(), kind="sow", title=title, status="approved", approved_version=1, approved_at=now
    )
    return documents.build(proposal, version, lead, locale=locale, audience="client")


@pytest.mark.parametrize("locale", ["bg", "en"])
def test_long_tables_continue_on_the_next_page_with_their_header(locale):
    rows = 40
    item = "Проверява и потвърждава съдържанието, снимките и цените на продуктите. " * 5
    content = {
        **COMPLETE,
        "scope": "\n\n".join(f"Абзац {n}: ъгъл, щъркел, ѝ, „кавички“ – тире, №, €." for n in range(1, 41)),
        "responsibilities": [{"party": "client", "item": f"Р{n}. {item}"} for n in range(1, rows + 1)],
    }
    title = "Много дълго заглавие на предложението за свързване на системите " * 3
    document = _document(content, locale, title)
    found = pdf_text.pages(render_pdf(document))
    everything = " ".join(found)
    # Every row and paragraph is there, once and whole.
    for n in range(1, rows + 1):
        assert everything.count(f"Р{n}. {item.strip()}") == 1, n
    for n in range(1, 41):
        assert f"Абзац {n}: ъгъл, щъркел, ѝ, „кавички“ – тире, №, €." in everything, n
    assert " ".join(title.split()) in everything
    header = documents.TEXTS[locale]["responsibilities"][0] + " " + documents.TEXTS[locale]["responsibilities"][1]
    with_rows = [page for page in found if "Проверява и потвърждава" in page]
    assert len(with_rows) >= 3 and all(header in page for page in with_rows)
    assert ("Страница 1 от" if locale == "bg" else "Page 1 of") in found[0]


@pytest.mark.parametrize("locale", ["bg", "en"])
def test_the_file_states_its_language_and_its_title(locale):
    pdf = render_pdf(_document(COMPLETE, locale, "Оферта за магазин"))
    assert f"/Lang ({locale})".encode() in pdf
    (info,) = [body for body in pdf_text._objects(pdf).values() if b"/Title" in body]
    assert "Оферта за магазин".encode("utf-16-be") in pdf_text._literal(info)
    assert b"/DisplayDocTitle true" in pdf


def test_a_long_title_does_not_run_into_the_brand_and_a_heading_is_never_alone():
    from app.reports.pdf import _header_title, _register_fonts

    regular, bold = _register_fonts()
    title = "Много дълго заглавие на предложението за свързване на магазина, склада и счетоводството"
    fitted = _header_title(title, documents.BRAND, regular, bold)
    assert fitted.endswith("…") and title.startswith(fitted[:-1])
    brand = stringWidth(documents.BRAND, bold, 10.5)
    assert 29 * mm + brand < A4[0] - 18 * mm - stringWidth(fitted, regular, 8.5)
    assert _header_title("Кратко", documents.BRAND, regular, bold) == "Кратко"
    assert _header_title("Щ" * 200, documents.BRAND, regular, bold).endswith("Щ…")
    # Whatever stands above the table, its heading is on the page where the table starts.
    rows = [{"party": "client", "item": "Първи ред на таблицата"}]
    starts = set()
    for lines in range(14, 40):
        content = {**COMPLETE, "deliverables": ["Ред"] * lines, "responsibilities": rows}
        for number, page in enumerate(pdf_text.pages(render_pdf(_document(content)))):
            assert ("Отговорности" in page) == ("Първи ред на таблицата" in page), lines
            if "Отговорности" in page:
                starts.add(number)
    assert starts == {0, 1}, "the section never reached the end of the first page"


def test_a_document_that_is_too_long_is_refused_and_not_cut(admin_client, lead, documents_on, monkeypatch):
    long = ["Много подробно описание на резултата. " * 13] * 40
    names = ("deliverables", "assumptions", "exclusions", "dependencies", "facts")
    with pytest.raises(ReportTooLarge):
        render_pdf(_document({**COMPLETE, **{name: long for name in names}}))
    # The same through the route, with a lower limit: a request this long would already be too large to send.
    monkeypatch.setattr("app.reports.document.MAX_CHARACTERS", 200)
    p = _create(admin_client, lead, content=COMPLETE)
    response = admin_client.get(f"/api/admin/leads/{lead}/proposals/{p['id']}/document")
    assert response.status_code == 422 and response.json()["code"] == "document_too_large"


def test_only_administrators_get_documents_and_new_versions(admin_client, lead, db, documents_on):
    p = _create(admin_client, lead, content=COMPLETE)
    base = f"/api/admin/leads/{lead}/proposals/{p['id']}"
    for role in ("editor", "viewer"):
        other = staff_client(db, f"doc.{role}@example.com", role)
        assert other.get(f"{base}/document").status_code == 403
        assert other.get(f"{base}/diff", params={"from": 1, "to": 1}).status_code == 403
        assert other.post(f"{base}/revise", json={"expected_revision": 1}).status_code == 403
