"""The owner's control panel (docs/CONTROL_PANEL.md): known figures, periods, roles, export and the site check."""

from __future__ import annotations

import csv
import hashlib
import io
import json
import uuid
from datetime import UTC, date, datetime, timedelta

import pytest
from sqlalchemy import select

from app.accounts.models import CustomerAccount
from app.config import get_settings
from app.control import business, sitecheck
from app.control import service as control
from app.control.models import SiteCheckReport
from app.control.sitecheck import Answer
from app.crm.models import LeadTask, LeadWorkEvent
from app.invoicing.models import AccountingDocument
from app.models import AuditLog, Lead
from app.opportunities.models import LeadProposal
from app.quotations.models import Quotation
from app.workspace.models import CustomerWorkspace
from tests.test_catalogue_api import staff_client

URL = "/api/admin/control"
NOW = datetime(2027, 3, 15, 12, 0, tzinfo=UTC)
MARCH = (date(2027, 3, 1), date(2027, 3, 31))


def site_flags(**on: bool) -> str:
    names = [key for address, key, _ in sitecheck.MODULES.values() if address == "/api/site-flags"]
    return json.dumps({name: on.get(name, False) for name in names})


def add_lead(db, created: datetime, **overrides) -> Lead:
    values = {
        "service": "seo",
        "submitted_service": "seo",
        "name": "Клиент",
        "company": "Фирма",
        "email": "client@first-client.bg",
        "message": "Запитване",
        "status": "NEW",
        "privacy_acknowledged_at": created,
        "privacy_notice_version": "test",
        "created_at": created,
        **overrides,
    }
    lead = Lead(**values)
    db.add(lead)
    db.flush()
    return lead


def add_quotation(db, lead: Lead, published: datetime, **overrides) -> Quotation:
    proposal = LeadProposal(lead_id=lead.id, kind="proposal", title="Оферта", status="draft")
    db.add(proposal)
    db.flush()
    quotation = Quotation(
        lead_id=lead.id,
        proposal_id=proposal.id,
        version_number=overrides.pop("version_number", 1),
        token_hash=hashlib.sha256(uuid.uuid4().bytes).hexdigest(),
        locale="bg",
        published_at=published,
        **overrides,
    )
    db.add(quotation)
    db.flush()
    return quotation


def figures(db, period=MARCH, now=NOW):
    data = business.business(db, get_settings(), *period, now=now)
    return data, {item.key: item for item in data.metrics}


# --- Business figures ----------------------------------------


def test_an_empty_database_gives_zeros_and_says_which_figures_have_no_source(db):
    data, by = figures(db)
    assert by["enquiries_new"].value == 0 and by["enquiries_new"].status == "ok"
    assert by["potential_one_time"].status == "empty" and by["potential_one_time"].value is None
    for key in ("accepted_value", "invoiced", "received", "renewals_soon"):
        assert (by[key].status, by[key].value) == ("no_source", None), key
    assert data.cohort.enquiries == 0 and data.cohort.share is None
    assert data.quotations == [] and all(gap.count == 0 for gap in data.gaps)


def test_known_records_give_the_expected_figures(db):
    inside = datetime(2027, 3, 10, 9, 0, tzinfo=UTC)
    basket = {
        "kind": "quote_basket",
        "basket": {"totals": {"one_time_from": 1200, "monthly_from": 90, "priced_lines": 2}},
    }
    unpriced = {
        "kind": "quote_basket",
        "basket": {"totals": {"one_time_from": 0, "monthly_from": 0, "priced_lines": 0}},
    }
    review = {"kind": "project_configurator", "review": {"totals": {"one_time_from": 800, "monthly_from": 0}}}
    first = add_lead(db, inside, service_details=basket)
    second = add_lead(db, inside, service_details=review, status="CONTACTED", company=None)
    add_lead(db, inside, service_details=unpriced)
    add_lead(db, inside, service_details=basket, status="LOST")
    add_lead(db, datetime(2027, 2, 1, tzinfo=UTC), status="PROPOSAL")
    add_quotation(db, first, inside, valid_until=date(2027, 3, 20))
    add_quotation(db, second, inside, valid_until=date(2027, 3, 1))
    third = add_lead(db, inside, status="WON")
    decided = {"status": "accepted", "decided_at": inside + timedelta(days=2), "decision_name": "Клиент"}
    add_quotation(db, third, inside, version_number=3, **decided)
    db.add_all(
        [
            LeadTask(lead_id=first.id, title="Обаждане", due_on=date(2027, 3, 14)),
            LeadTask(lead_id=first.id, title="Среща", due_on=date(2027, 3, 16)),
            LeadTask(lead_id=first.id, title="Готово", due_on=date(2027, 3, 1), state="done", done_at=inside),
        ]
    )
    db.commit()

    data, by = figures(db)
    assert {key: by[key].value for key in ("enquiries_new", "enquiries_unhandled", "quotations_waiting")} == {
        "enquiries_new": 5,
        "enquiries_unhandled": 2,
        "quotations_waiting": 1,
    }
    assert by["quotations_expiring"].value == 1
    assert (by["tasks_overdue"].value, by["tasks_due_soon"].value) == (1, 1)
    # Open enquiries with a published starting price: 1200 + 800; the lost one and the unpriced one add nothing.
    assert (by["potential_one_time"].value, by["potential_one_time"].counted, by["potential_one_time"].of) == (
        2000,
        2,
        4,
    )
    assert by["potential_monthly"].value == 90
    assert by["quotations_accepted"].value == 1
    # An accepted quotation is not an amount: its price is text in the approved version.
    assert by["accepted_value"].status == "no_source" and by["accepted_value"].of == 1
    states = {row.lead_reference: (row.status, row.version) for row in data.quotations}
    assert states == {
        first.reference: ("published", 1),
        second.reference: ("expired", 1),
        third.reference: ("accepted", 3),
    }
    gaps = {gap.key: gap.count for gap in data.gaps}
    assert gaps["enquiry_without_company"] == 1 and gaps["accepted_without_project"] == 1
    assert gaps["enquiry_without_owner"] == 4


def test_the_reply_time_counts_only_replies_a_person_recorded(db):
    received = datetime(2027, 3, 10, 9, 0, tzinfo=UTC)  # Wednesday, 11:00 in Sofia
    _, by = figures(db)
    assert (by["reply_time"].status, by["reply_time"].value) == ("empty", None)
    assert (by["reply_missing"].status, by["reply_missing"].value) == ("ok", 0)

    for hours in (1, 3):
        lead = add_lead(db, received, status="CONTACTED")
        reply = {"kind": "reply", "channel": "email", "occurred_at": received + timedelta(hours=hours)}
        db.add(LeadWorkEvent(lead_id=lead.id, number=1, **reply))
    add_lead(db, received)
    add_lead(db, received, status="CONTACTED")  # moved on, but nobody wrote down a reply
    demo = add_lead(db, received, source=business.SYNTHETIC_SOURCE)
    db.add(LeadWorkEvent(lead_id=demo.id, number=1, kind="reply", channel="email", occurred_at=received))
    db.commit()

    _, by = figures(db)
    assert (by["reply_time"].value, by["reply_time"].counted, by["reply_time"].of) == (120, 2, 4)
    assert (by["reply_missing"].value, by["reply_missing"].of) == (2, 4)


def test_a_changed_status_moves_the_record_and_never_counts_it_twice(db):
    lead = add_lead(db, datetime(2027, 3, 10, tzinfo=UTC))
    db.commit()
    assert figures(db)[1]["enquiries_unhandled"].value == 1
    lead.status = "WON"
    db.commit()
    _, by = figures(db)
    assert (by["enquiries_unhandled"].value, by["enquiries_new"].value) == (0, 1)


def test_the_days_of_a_period_are_days_in_sofia(db):
    # 22:30 UTC on 28 February is already 1 March in Sofia (UTC+2); 21:30 UTC on 31 March is past midnight (UTC+3).
    add_lead(db, datetime(2027, 2, 28, 22, 30, tzinfo=UTC))
    add_lead(db, datetime(2027, 2, 28, 21, 30, tzinfo=UTC))
    add_lead(db, datetime(2027, 3, 31, 20, 30, tzinfo=UTC))
    add_lead(db, datetime(2027, 3, 31, 21, 30, tzinfo=UTC))
    db.commit()
    assert figures(db)[1]["enquiries_new"].value == 2
    assert figures(db, (date(2027, 2, 28), date(2027, 2, 28)))[1]["enquiries_new"].value == 1
    assert figures(db, (date(2027, 4, 1), date(2027, 4, 1)))[1]["enquiries_new"].value == 1


@pytest.mark.parametrize(
    "overrides",
    [
        {"source": "synthetic_seed"},
        {"email": "a@Example.com"},
        {"email": "a@mail.example.org"},
        {"email": "a@shop.test"},
    ],
)
def test_demonstration_records_are_left_out_and_counted_apart(db, overrides):
    inside = datetime(2027, 3, 10, tzinfo=UTC)
    demo = add_lead(db, inside, **overrides)
    add_quotation(db, demo, inside)
    db.add(LeadTask(lead_id=demo.id, title="Проба", due_on=date(2027, 3, 1)))
    db.commit()
    data, by = figures(db)
    assert data.excluded_demo == 1 and data.quotations == []
    assert all(
        by[key].value == 0 for key in ("enquiries_new", "enquiries_unhandled", "quotations_waiting", "tasks_overdue")
    )


def test_the_share_follows_the_same_enquiries_and_waits_for_the_whole_window(db):
    start = datetime(2027, 3, 5, tzinfo=UTC)
    leads = [add_lead(db, start) for _ in range(4)]
    accepted = {"status": "accepted", "decision_name": "Клиент"}
    add_quotation(db, leads[0], start, decided_at=start + timedelta(days=20), **accepted)
    # A second accepted quotation of the same enquiry, and one accepted after the window.
    add_quotation(db, leads[0], start, decided_at=start + timedelta(days=30), **accepted)
    add_quotation(db, leads[1], start, decided_at=start + timedelta(days=91), **accepted)
    # An earlier enquiry accepted during the period belongs to its own period.
    add_quotation(db, add_lead(db, datetime(2027, 1, 5, tzinfo=UTC)), start, decided_at=start, **accepted)
    db.commit()
    early, _ = figures(db, now=datetime(2027, 6, 1, tzinfo=UTC))
    assert (early.cohort.enquiries, early.cohort.accepted, early.cohort.mature, early.cohort.share) == (
        4,
        1,
        False,
        None,
    )
    late, _ = figures(db, now=datetime(2027, 7, 15, tzinfo=UTC))
    assert (late.cohort.accepted, late.cohort.mature, late.cohort.share) == (1, True, 0.25)


def test_invoiced_and_received_are_different_figures(db, monkeypatch):
    inside = datetime(2027, 3, 10, tzinfo=UTC)
    account = CustomerAccount(email="buyer@first-client.bg", password_hash="x", privacy_notice_version="test")
    db.add(account)
    db.flush()
    workspace = CustomerWorkspace(owner_account_id=account.id)
    db.add(workspace)
    db.flush()

    def document(kind: str, amount: int, **overrides) -> None:
        values = {"status": "issued", "issued_at": inside, "currency": "EUR", "created_at": inside, **overrides}
        db.add(
            AccountingDocument(
                workspace_id=workspace.id,
                kind=kind,
                amount_minor=amount,
                source_key=uuid.uuid4().hex,
                description="x",
                buyer={},
                tax={},
                **values,
            )
        )

    document("invoice", 100_000)
    document("invoice", 20_050, stripe_payment_ref="pi_1")
    document("credit_note", 5_000, stripe_refund_ref="re_1")
    document("proforma", 77_700)
    document("invoice", 99_900, demo=True)
    document("invoice", 88_800, status="queued", issued_at=None)
    document("invoice", 11_100, issued_at=datetime(2027, 4, 2, tzinfo=UTC), created_at=datetime(2027, 4, 2, tzinfo=UTC))
    db.commit()
    _, by = figures(db)
    assert (by["invoiced"].value, by["invoiced"].counted) == (1150.5, 3)
    assert (by["received"].status, by["received"].value) == ("no_source", None)
    monkeypatch.setattr(get_settings(), "billing_provider", "stripe")
    assert figures(db)[1]["received"].value == 150.5


# --- Routes ----------------------------------------


def test_business_figures_are_for_administrators_and_the_site_check_for_all_staff(admin_client, db):
    assert admin_client.get(f"{URL}/business").status_code == 200
    for role in ("editor", "viewer"):
        person = staff_client(db, f"{role}@example.com", role)
        assert person.get(f"{URL}/business").status_code == 403
        assert person.get(f"{URL}/business.csv").status_code == 403
        assert person.get(f"{URL}/technical").status_code == 200


def test_the_period_is_checked(admin_client):
    get = admin_client.get
    assert get(f"{URL}/business?from=2027-03-02&to=2027-03-01").status_code == 422
    assert get(f"{URL}/business?from=2026-01-01&to=2027-03-01").status_code == 422
    assert get(f"{URL}/business?from=yesterday").status_code == 422
    answer = get(f"{URL}/business?from=2027-03-01&to=2027-03-01")
    assert answer.json()["period_from"] == "2027-03-01" and answer.headers["cache-control"] == "no-store"


def test_the_export_holds_no_personal_data_and_no_formula(admin_client, db):
    lead = add_lead(
        db, datetime.now(UTC), name="=HYPERLINK(1)", company="+Фирма", email="secret.person@first-client.bg"
    )
    add_quotation(db, lead, datetime.now(UTC))
    db.commit()
    answer = admin_client.get(f"{URL}/business.csv")
    assert answer.status_code == 200 and "attachment" in answer.headers["content-disposition"]
    assert all(text not in answer.text for text in ("secret.person", "HYPERLINK", "Фирма"))
    rows = list(csv.reader(io.StringIO(answer.text)))
    assert tuple(rows[0]) == business.CSV_COLUMNS and all(len(row) == len(rows[0]) for row in rows)
    assert all(cell[:1] not in "=+-@\t\r" for row in rows for cell in row if cell)
    assert ["quotation", lead.reference, "", "version", "1", "", "", "published"] in rows
    entry = db.scalars(select(AuditLog).where(AuditLog.action == "control.export")).one()
    assert set(entry.details) == {"from", "to"}


def test_the_technical_view_says_on_or_off_and_nothing_else(admin_client, monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "project_brief_enabled", True)
    body = admin_client.get(f"{URL}/technical").json()
    assert body["last_check"] is None and body["failed_since"] is None
    assert {tuple(sorted(item)) for item in body["modules"]} == {("enabled", "key")}
    assert {"key": "project_brief", "enabled": True} in body["modules"]
    assert settings.secret_key not in json.dumps(body) and settings.site_url not in json.dumps(body)


def test_an_interrupted_check_never_replaces_the_last_valid_one(admin_client, db):
    old = datetime.now(UTC) - timedelta(days=8)
    good = control.store(
        db, sitecheck.Report(True, 10, 5, {"title": ["/bg: x"]}), base="http://web:3000", started_at=old
    )
    good.finished_at = old
    db.commit()
    control.store(db, sitecheck.Report(False, 0, 0, {"site": ["x"]}), base="http://web:3000", started_at=old)
    body = admin_client.get(f"{URL}/technical").json()
    check = body["last_check"]
    assert (check["pages"], check["problems"], check["host"], check["stale"]) == (10, 1, "web", True)
    assert check["age_hours"] >= 191 and body["failed_since"] is not None


def test_old_reports_are_removed(db):
    row = control.store(db, sitecheck.Report(True, 1, 1, {}), base="http://web:3000", started_at=datetime.now(UTC))
    assert control.purge_expired(db, dry_run=True) == 0
    row.expires_at = datetime.now(UTC) - timedelta(days=1)
    db.commit()
    assert control.purge_expired(db, dry_run=True) == 1 and control.purge_expired(db) == 1
    assert db.scalars(select(SiteCheckReport)).all() == []


# --- The site check ----------------------------------------

BASE = "http://web:3000"
SITE = "https://site.example"


def html_page(path: str, other: str, *, links: str = "", extra: str = "", title: str = "") -> str:
    bg, en = (path, other) if path.startswith("/bg") else (other, path)
    return (
        f"<html><head><title>{title or path}</title>"
        f'<meta name="description" content="A long enough description of the page {path}">'
        f'<link rel="canonical" href="{SITE}{path}">'
        f'<link rel="alternate" hrefLang="bg" href="{SITE}{bg}"><link rel="alternate" hrefLang="en" href="{SITE}{en}">'
        f'{extra}</head><body><svg><title>icon</title></svg><h1 id="top">x</h1>{links}</body></html>'
    )


def site(**changes) -> dict[str, Answer]:
    """A small site without a problem. Keyword `pages` replaces single answers."""

    def nav(*hrefs: str) -> str:
        return "".join(f'<a href="{href}">x</a>' for href in hrefs)

    nav_bg = nav("/bg/uslugi", "/bg/kontakti?usluga=seo", "/bg/uslugi#top", "/bg")
    nav_en = nav("/en/services", "/en/contact?service=seo", "mailto:a@b.c", "/en")
    pairs = [("/bg", "/en"), ("/bg/uslugi", "/en/services"), ("/bg/kontakti", "/en/contact")]
    answers = {}
    for bg, en in pairs:
        answers[bg] = Answer(200, {}, html_page(bg, en, links=nav_bg))
        answers[en] = Answer(200, {}, html_page(en, bg, links=nav_en))
    locs = "".join(f"<url><loc>{SITE}{path}</loc></url>" for path in answers)
    answers["/sitemap.xml"] = Answer(200, {}, f"<urlset>{locs}</urlset>")
    answers["/robots.txt"] = Answer(200, {}, f"Disallow: /admin\nDisallow: /api/\nSitemap: {SITE}/sitemap.xml")
    answers["/"] = Answer(307, {"location": f"{SITE}/bg"}, "")
    answers["/api/configurator-flag"] = Answer(200, {}, '{"enabled": false}')
    answers["/api/site-flags"] = Answer(200, {}, site_flags())
    answers.update(changes.get("pages", {}))
    return answers


def crawl(answers: dict[str, Answer], **options) -> sitecheck.Report:
    def fetch(url: str, _follow: bool) -> Answer:
        assert url.startswith(BASE), f"the check left the site: {url}"
        path = url[len(BASE) :].split("?")[0].split("#")[0]
        return answers.get(path, Answer(404, {}, ""))

    return sitecheck.check(BASE, origins=[SITE], services=["seo"], fetch=fetch, workers=1, **options)


def test_a_sound_site_has_no_findings():
    report = crawl(site())
    assert report.findings == {} and report.complete and report.pages == 6


def ok(body: str) -> Answer:
    return Answer(200, {}, body)


def services(**options) -> str:
    return html_page("/bg/uslugi", "/en/services", **options)


def linking(href: str) -> Answer:
    return ok(services(links=f'<a href="{href}">x</a>'))


PROBLEMS = [
    ("status", "/bg/uslugi", Answer(500, {}, "")),
    ("title", "/bg/uslugi", ok(services().replace("<title>/bg/uslugi</title>", ""))),
    ("duplicate title", "/bg/uslugi", ok(services(title="/bg"))),
    (
        "canonical",
        "/bg/uslugi",
        ok(services().replace('canonical" href="' + SITE, 'canonical" href="https://other.example')),
    ),
    ("hreflang", "/bg/uslugi", ok(html_page("/bg/uslugi", "/en/contact"))),
    ("noindex", "/bg/uslugi", ok(services(extra='<meta name="robots" content="noindex">'))),
    ("json-ld", "/bg/uslugi", ok(services(extra='<script type="application/ld+json">{"a":</script>'))),
    ("broken link", "/bg/uslugi", linking("/bg/nyama")),
    ("missing section", "/bg/uslugi", linking("/bg/kontakti#nyama")),
    ("enquiry link", "/bg/uslugi", linking("/bg/kontakti?usluga=magia")),
    ("robots", "/robots.txt", ok("Disallow: /admin")),
    ("root", "/", ok("")),
    ("optional part", "/api/site-flags", ok(site_flags(projectBrief=True))),
    ("optional part", "/bg/proektno-rezyume", ok("")),
    ("optional part", "/api/site-flags", ok("{}")),
    ("app file", "/bg/prilozhenie", ok("")),
]


@pytest.mark.parametrize(("kind", "path", "answer"), PROBLEMS)
def test_each_kind_of_problem_is_found(kind, path, answer):
    report = crawl(site(pages={path: answer}))
    assert kind in report.findings and report.problems >= 1


def test_a_page_nobody_links_to_is_found():
    pages = site()
    pages["/sitemap.xml"] = Answer(
        200, {}, pages["/sitemap.xml"].body.replace("</urlset>", f"<url><loc>{SITE}/bg/sama</loc></url></urlset>")
    )
    pages["/bg/sama"] = Answer(200, {}, html_page("/bg/sama", "/en/services"))
    assert crawl(pages).findings["no inbound link"] == ["/bg/sama: no other page links to it"]


def test_the_site_and_the_api_must_agree_about_an_optional_part():
    shown = site(
        pages={
            "/api/site-flags": Answer(200, {}, site_flags(projectBrief=True)),
            "/bg/proektno-rezyume": Answer(200, {}, ""),
            "/en/project-summary": Answer(200, {}, ""),
        }
    )
    assert crawl(shown, modules={"project_brief": True}).findings == {}
    assert crawl(shown, modules={"project_brief": False}).findings["optional part"] == [
        "project_brief: on in the site only"
    ]


def test_the_page_and_the_offered_file_must_name_the_same_version():
    def offered(version: str) -> dict[str, Answer]:
        page = Answer(200, {}, "<p>1.2.0</p>")
        target = {"location": f"https://files.example/app-{version}.apk"}
        return site(pages={"/bg/prilozhenie": page, "/en/app": page, "/android.apk": Answer(302, target, "")})

    assert crawl(offered("1.2.0")).findings == {}
    assert len(crawl(offered("1.3.0")).findings["app file"]) == 2


def test_without_a_sitemap_the_check_is_not_complete():
    report = crawl(site(pages={"/sitemap.xml": Answer(503, {}, "")}))
    assert not report.complete and report.problems == 1


def test_the_command_stores_a_report_even_when_the_site_does_not_answer(db, capsys, monkeypatch):
    from app.cli import main

    def refuse(*_args, **_options):
        raise ConnectionRefusedError

    monkeypatch.setattr("app.cli.sitecheck.check", refuse)
    assert main(["site-check", "--base", "http://web:3000"]) == 1
    row = db.scalars(select(SiteCheckReport)).one()
    assert not row.complete and row.host == "web"
    assert "complete=False" in capsys.readouterr().out
