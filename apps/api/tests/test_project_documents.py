"""Project documents (app/projects/documents.py): upload, versions, publication, download, approvals, feedback."""

# ruff: noqa: E501, F811  (long, readable assertions; fixtures imported from test_projects are used as arguments)
from __future__ import annotations

import io
import uuid
import zipfile
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import func, select, text
from sqlalchemy.exc import DBAPIError, IntegrityError

from app import release_gates
from app.accounts.models import CustomerAccount
from app.compliance import service as compliance_service
from app.config import Settings, get_settings
from app.models import AuditLog
from app.projects import documents, storage
from app.projects.delivery_models import HANDOVER_KEYS, DocumentReview, ProjectChange, ProjectHandoverItem
from app.projects.delivery_schemas import without_credentials
from app.projects.doc_models import (
    DocumentApproval,
    DocumentComment,
    ProjectDocument,
    ProjectDocumentVersion,
)
from app.projects.models import CommercialProject, ProjectEvent
from app.workspace.models import CustomerWorkspace, WorkspaceMember
from tests.test_accounts import PASSWORD
from tests.test_catalogue_api import staff_client
from tests.test_opportunities import COMPLETE
from tests.test_projects import (  # noqa: F401  (fixtures and helpers shared with the project tests)
    ACTIVE,
    API,
    CUSTOMER,
    another_customer,
    configured_lead,
    csrf,
    customer,
    inbox,
    make_project,
    move,
    signup,
    staff_get,
    with_quotation,
)
from tests.test_security import _production

ADMIN = "/api/admin"
OCTET = "application/octet-stream"


def pdf(tag: str = "a") -> bytes:
    return b"%PDF-1.7\n1 0 obj\n<< /Note (" + tag.encode() + b") >>\nendobj\n%%EOF\n"


def ooxml(part: str = "word/document.xml", extra: tuple[str, ...] = ()) -> bytes:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("[Content_Types].xml", "<Types/>")
        archive.writestr(part, "<doc/>")
        for name in extra:
            archive.writestr(name, "x")
    return buffer.getvalue()


@pytest.fixture
def docs(customer, inbox, monkeypatch, tmp_path):
    """Documents, staff uploads and customer uploads on, a private directory of their own, scanning not required."""
    settings = get_settings()
    monkeypatch.setattr(settings, "project_documents_enabled", True)
    monkeypatch.setattr(settings, "project_uploads_enabled", True)
    monkeypatch.setattr(settings, "project_client_uploads_enabled", True)
    monkeypatch.setattr(settings, "project_upload_require_scan", False)
    monkeypatch.setattr(settings, "project_storage_dir", str(tmp_path / "files"))
    monkeypatch.setattr(settings, "project_upload_rate_limit", 500)
    monkeypatch.setattr(settings, "project_download_rate_limit", 500)
    monkeypatch.setattr(settings, "project_read_rate_limit", 500)
    return tmp_path / "files"


def headers(
    filename: str, title: str | None = None, category: str | None = None, note: str | None = None, expected=None
):
    out = {"content-type": OCTET, "x-file-name": quote(filename)}
    if title is not None:
        out["x-document-title"] = quote(title)
    if category is not None:
        out["x-document-category"] = category
    if note is not None:
        out["x-version-note"] = quote(note)
    if expected is not None:
        out["x-expected-version"] = str(expected)
    return out


def active_project(admin_client, lead, **overrides) -> dict:
    project = make_project(admin_client, lead, **overrides)
    response = move(admin_client, project, "quotation")
    assert response.status_code == 200, response.text
    return response.json()


def staff_upload(
    admin_client, project_id, data=None, filename="plan.pdf", title="Дизайн на сайта", category="design", **kw
):
    return admin_client.post(
        f"{ADMIN}/projects/{project_id}/documents",
        content=pdf() if data is None else data,
        headers=headers(filename, title, category, **kw),
    )


def staff_version(admin_client, project_id, document_id, data, filename="plan.pdf", expected=None, note=None):
    return admin_client.post(
        f"{ADMIN}/projects/{project_id}/documents/{document_id}/versions",
        content=data,
        headers=headers(filename, expected=expected, note=note),
    )


def staff_docs(admin_client, project_id) -> list[dict]:
    return admin_client.get(f"{ADMIN}/projects/{project_id}/documents").json()["documents"]


def publish(admin_client, project_id, document_id, number=1):
    return admin_client.post(f"{ADMIN}/projects/{project_id}/documents/{document_id}/versions/{number}/publish")


def published_document(admin_client, project_id, **kw) -> dict:
    response = staff_upload(admin_client, project_id, **kw)
    assert response.status_code == 201, response.text
    document = response.json()["documents"][-1]
    assert publish(admin_client, project_id, document["id"]).status_code == 200
    return document


def request_approval(admin_client, project_id, document_id, number=1, message=None):
    return admin_client.post(
        f"{ADMIN}/projects/{project_id}/documents/{document_id}/versions/{number}/approvals",
        json={"message": message} if message else {},
    )


def customer_docs(client, project_id, extra=None) -> dict:
    response = client.get(f"{API}/{project_id}/documents", headers=extra or {})
    assert response.status_code == 200, response.text
    return response.json()


def decide(client, project_id, approval_id, decision, version, comment=None, extra=None):
    body = {"expected_version": version, "decision": decision, **({"comment": comment} if comment else {})}
    return client.post(
        f"{API}/{project_id}/approvals/{approval_id}/decision", json=body, headers={**csrf(client), **(extra or {})}
    )


def client_upload(client, project_id, data, filename="brief.pdf", title="Задание", category="brief", extra=None, **kw):
    return client.post(
        f"{API}/{project_id}/documents",
        content=data,
        headers={**csrf(client), **headers(filename, title, category, **kw), **(extra or {})},
    )


def stored_files(root) -> list:
    return [p for p in root.rglob("*") if p.is_file()] if root.exists() else []


# --- Flags and the release gate ---------------------------------------------------------------------------


def test_everything_answers_404_while_documents_are_off(customer, admin_client, configured_lead, monkeypatch, inbox):
    project = active_project(admin_client, configured_lead)
    settings = get_settings()
    assert (
        settings.project_documents_enabled is False
        and Settings.model_fields["project_uploads_enabled"].default is False
    )
    assert Settings.model_fields["project_client_uploads_enabled"].default is False
    assert customer.get(f"{API}/{project['id']}/documents").status_code == 404
    assert admin_client.get(f"{ADMIN}/projects/{project['id']}/documents").status_code == 404
    assert staff_upload(admin_client, project["id"]).status_code == 404


def test_uploads_have_flags_of_their_own(customer, admin_client, configured_lead, docs, monkeypatch):
    project = active_project(admin_client, configured_lead)
    monkeypatch.setattr(get_settings(), "project_uploads_enabled", False)
    assert staff_upload(admin_client, project["id"]).status_code == 404
    assert client_upload(customer, project["id"], pdf()).status_code == 404
    assert (
        admin_client.get(f"{ADMIN}/projects/{project['id']}/documents").status_code == 200
    )  # listing needs documents only
    limits = customer_docs(customer, project["id"])["limits"]
    assert limits["upload"] is False and limits["client_upload"] is False
    monkeypatch.setattr(get_settings(), "project_uploads_enabled", True)
    monkeypatch.setattr(get_settings(), "project_client_uploads_enabled", False)
    assert staff_upload(admin_client, project["id"]).status_code == 201
    assert client_upload(customer, project["id"], pdf()).status_code == 404
    assert customer_docs(customer, project["id"])["limits"]["client_upload"] is False


def test_production_refuses_documents_without_projects_and_uploads_without_the_review(monkeypatch):
    with pytest.raises(ValidationError, match="PROJECT_DOCUMENTS_ENABLED needs COMMERCIAL_PROJECTS_ENABLED"):
        _production(project_documents_enabled=True)
    with pytest.raises(ValidationError, match="PROJECT_UPLOADS_ENABLED needs PROJECT_DOCUMENTS_ENABLED"):
        _production(project_uploads_enabled=True)
    with pytest.raises(ValidationError, match="PROJECT_CLIENT_UPLOADS_ENABLED needs PROJECT_UPLOADS_ENABLED"):
        _production(project_client_uploads_enabled=True)
    assert release_gates.PROJECT_UPLOAD_REVIEW_APPROVED is False
    blockers = release_gates.open_blockers(customer_accounts_enabled=False, project_uploads_enabled=True)
    assert any(item.startswith("BLOCKER-COM-UPLOAD-01") for item in blockers)
    assert release_gates.open_blockers(customer_accounts_enabled=False, project_uploads_enabled=False) == []


# --- Staff upload, publication and the customer's view ----------------------------------------------------


def test_a_draft_is_invisible_until_an_administrator_publishes_it_and_then_the_bytes_match(
    customer, admin_client, configured_lead, docs
):
    project = active_project(admin_client, configured_lead)
    data = pdf("macket")
    response = staff_upload(admin_client, project["id"], data, filename="Макет v1.pdf", note="Първи вариант")
    assert response.status_code == 201, response.text
    document = response.json()["documents"][0]
    version = document["versions"][0]
    assert version["state"] == "draft" and version["number"] == 1 and version["filename"] == "Макет v1.pdf"
    assert (
        version["content_type"] == "application/pdf"
        and version["size_bytes"] == len(data)
        and len(version["sha256"]) == 64
    )

    assert customer_docs(customer, project["id"])["documents"] == []
    assert customer.get(f"{API}/{project['id']}/documents/{document['id']}/versions/1/download").status_code == 404

    assert publish(admin_client, project["id"], document["id"]).status_code == 200
    listed = customer_docs(customer, project["id"])["documents"]
    assert [d["title"] for d in listed] == ["Дизайн на сайта"] and listed[0]["versions"][0]["downloadable"] is True
    download = customer.get(f"{API}/{project['id']}/documents/{document['id']}/versions/1/download")
    assert download.status_code == 200 and download.content == data
    assert download.headers["content-type"] == "application/pdf"
    assert download.headers["content-disposition"].startswith("attachment;")
    assert "filename*=UTF-8''" + quote("Макет v1.pdf") in download.headers["content-disposition"]
    assert download.headers["x-content-type-options"] == "nosniff" and download.headers["cache-control"] == "no-store"
    assert "default-src 'none'" in download.headers["content-security-policy"]  # the API-wide policy: nothing runs
    # The customer sees the publication in the project history, without the staff member's name.
    history = customer.get(f"{API}/{project['id']}").json()["events"]
    assert any(
        e["kind"] == "delivery"
        and e["meta"] == {"action": "document_published", "document": "Дизайн на сайта", "version": 1}
        for e in history
    )


def test_publishing_twice_changes_nothing_and_a_withdrawn_version_is_gone_for_the_customer(
    customer, admin_client, configured_lead, docs, db
):
    project = active_project(admin_client, configured_lead)
    document = published_document(admin_client, project["id"])
    again = publish(admin_client, project["id"], document["id"])
    assert again.status_code == 200
    assert db.scalar(select(func.count()).select_from(ProjectEvent).where(ProjectEvent.kind == "delivery")) == 1
    withdrawn = admin_client.post(f"{ADMIN}/projects/{project['id']}/documents/{document['id']}/versions/1/withdraw")
    assert withdrawn.status_code == 200
    assert customer_docs(customer, project["id"])["documents"] == []
    assert customer.get(f"{API}/{project['id']}/documents/{document['id']}/versions/1/download").status_code == 404
    refused = publish(admin_client, project["id"], document["id"])
    assert refused.status_code == 409 and refused.json()["code"] == "version_state"


def test_nothing_is_published_or_asked_on_a_draft_project(admin_client, configured_lead, docs):
    draft = make_project(admin_client, configured_lead)
    response = staff_upload(admin_client, draft["id"])
    assert response.status_code == 201  # staff may prepare documents before the customer sees the project
    document = response.json()["documents"][0]
    refused = publish(admin_client, draft["id"], document["id"])
    assert refused.status_code == 409 and refused.json()["code"] == "project_draft"


def test_only_an_administrator_changes_anything_and_staff_see_drafts(admin_client, configured_lead, docs, db):
    project = active_project(admin_client, configured_lead)
    document = staff_upload(admin_client, project["id"]).json()["documents"][0]
    from tests.test_catalogue_api import staff_client

    for role in ("viewer", "editor"):
        other = staff_client(db, f"{role}.docs@example.com", role)
        assert other.get(f"{ADMIN}/projects/{project['id']}/documents").status_code == 403  # customer data: admin only
        assert (
            other.get(f"{ADMIN}/projects/{project['id']}/documents/{document['id']}/versions/1/download").status_code
            == 403
        )
        assert (
            other.post(f"{ADMIN}/projects/{project['id']}/documents/{document['id']}/versions/1/publish").status_code
            == 403
        )
        assert (
            other.post(
                f"{ADMIN}/projects/{project['id']}/documents", content=pdf(), headers=headers("a.pdf", "T", "design")
            ).status_code
            == 403
        )
    assert staff_docs(admin_client, project["id"])[0]["versions"][0]["state"] == "draft"


# --- Who can do what: sessions, tenants, roles -------------------------------------------------------------


def test_nothing_works_without_the_right_session(customer, admin_client, configured_lead, docs, inbox):
    from app.main import app

    project = active_project(admin_client, configured_lead)
    document = published_document(admin_client, project["id"])
    nobody = TestClient(app)
    base = f"{API}/{project['id']}"
    assert nobody.get(f"{base}/documents").status_code == 401
    assert nobody.get(f"{base}/documents/{document['id']}/versions/1/download").status_code == 401
    assert nobody.post(f"{base}/documents", content=pdf(), headers=headers("a.pdf", "T", "brief")).status_code == 401
    assert (
        nobody.post(
            f"{base}/approvals/{document['id']}/decision", json={"expected_version": 1, "decision": "approve"}
        ).status_code
        == 401
    )
    staff_base = f"{ADMIN}/projects/{project['id']}/documents"
    assert nobody.get(staff_base).status_code == 401
    assert nobody.post(staff_base, content=pdf(), headers=headers("a.pdf", "T", "design")).status_code in (401, 403)
    # A customer's own browser is not a staff session, and staff cookies do not open the customer routes.
    solo = another_customer(inbox, "solo.docs@example.com")
    assert solo.get(staff_base).status_code in (401, 403)
    assert solo.post(
        staff_base, content=pdf(), headers={**csrf(solo), **headers("a.pdf", "T", "design")}
    ).status_code in (401, 403)
    assert solo.get(f"{base}/documents").status_code == 404  # not their project


def test_a_post_without_the_csrf_header_is_refused(customer, admin_client, configured_lead, docs):
    project = active_project(admin_client, configured_lead)
    response = customer.post(f"{API}/{project['id']}/documents", content=pdf(), headers=headers("a.pdf", "T", "brief"))
    assert response.status_code in (401, 403)


def test_another_customer_and_another_project_see_nothing(customer, admin_client, configured_lead, docs, inbox, db):
    project = active_project(admin_client, configured_lead)
    other_project = active_project(admin_client, configured_lead, title="Друг проект")
    document = published_document(admin_client, project["id"])
    approval_doc = request_approval(admin_client, project["id"], document["id"], message="Моля, прегледайте")
    assert approval_doc.status_code == 201
    approval = approval_doc.json()["documents"][0]["versions"][0]["approval"]
    stranger = another_customer(inbox, "stranger.docs@example.com")

    base = f"{API}/{project['id']}"
    assert stranger.get(f"{base}/documents").status_code == 404
    assert stranger.get(f"{base}/documents/{document['id']}/versions/1/download").status_code == 404
    assert client_upload(stranger, project["id"], pdf()).status_code == 404
    assert decide(stranger, project["id"], approval["id"], "approve", 1).status_code == 404
    assert (
        stranger.post(
            f"{base}/documents/{document['id']}/comments",
            json={"version": 1, "body": "Здравейте"},
            headers=csrf(stranger),
        ).status_code
        == 404
    )

    # A document of one project is not reachable through another project of the same workspace.
    other = f"{API}/{other_project['id']}"
    assert customer.get(f"{other}/documents/{document['id']}/versions/1/download").status_code == 404
    assert decide(customer, other_project["id"], approval["id"], "approve", 1).status_code == 404
    assert (
        customer.post(
            f"{other}/documents/{document['id']}/comments",
            json={"version": 1, "body": "Здравейте"},
            headers=csrf(customer),
        ).status_code
        == 404
    )
    assert (
        admin_client.get(
            f"{ADMIN}/projects/{other_project['id']}/documents/{document['id']}/versions/1/download"
        ).status_code
        == 404
    )
    assert db.scalar(select(DocumentApproval.state).where(DocumentApproval.id == approval["id"])) == "pending"


def test_roles_decide_in_the_workspace_and_members_only_read_comment_and_upload(
    customer, admin_client, configured_lead, docs, inbox, db
):
    project = active_project(admin_client, configured_lead)
    document = published_document(admin_client, project["id"])
    approval = request_approval(admin_client, project["id"], document["id"]).json()["documents"][0]["versions"][0][
        "approval"
    ]
    workspace = db.scalar(select(CustomerWorkspace))
    member = another_customer(inbox, "member.docs@example.com")
    billing = another_customer(inbox, "billing.docs@example.com")
    for email, role in (("member.docs@example.com", "member"), ("billing.docs@example.com", "billing")):
        account = db.scalar(select(CustomerAccount).where(CustomerAccount.email == email))
        db.add(WorkspaceMember(workspace_id=workspace.id, account_id=account.id, role=role))
    db.commit()
    header = {"X-Workspace": str(workspace.id)}

    view = customer_docs(member, project["id"], header)
    assert view["can_decide"] is False and customer_docs(billing, project["id"], header)["can_decide"] is True
    refused = decide(member, project["id"], approval["id"], "approve", 1, extra=header)
    assert refused.status_code == 403 and refused.json()["code"] == "role_not_allowed"
    commented = member.post(
        f"{API}/{project['id']}/documents/{document['id']}/comments",
        json={"version": 1, "body": "Харесва ми цветът"},
        headers={**csrf(member), **header},
    )
    assert commented.status_code == 201
    assert client_upload(member, project["id"], pdf("m"), extra=header).status_code == 201
    accepted = decide(billing, project["id"], approval["id"], "approve", 1, extra=header)
    assert accepted.status_code == 200
    row = db.get(DocumentApproval, approval["id"])
    db.refresh(row)
    assert row.state == "approved" and row.decided_by_account_id == db.scalar(
        select(CustomerAccount.id).where(CustomerAccount.email == "billing.docs@example.com")
    )


# --- File security ----------------------------------------------------------------------------------------


def test_an_oversized_file_is_refused_and_nothing_is_kept(
    customer, admin_client, configured_lead, docs, monkeypatch, db
):
    project = active_project(admin_client, configured_lead)
    monkeypatch.setattr(get_settings(), "project_upload_max_bytes", 1024)
    big = pdf() + b"x" * 2000
    response = staff_upload(admin_client, project["id"], big)
    assert response.status_code == 413 and response.json()["code"] == "file_too_large"
    declared = admin_client.post(
        f"{ADMIN}/projects/{project['id']}/documents",
        content=b"%PDF-1.7\n",
        headers={**headers("a.pdf", "T", "design"), "content-length": "999999"},
    )
    assert declared.status_code in (400, 413)
    assert client_upload(customer, project["id"], big).status_code == 413
    assert stored_files(docs) == [] and db.scalar(select(func.count()).select_from(ProjectDocumentVersion)) == 0
    assert db.scalar(select(func.count()).select_from(ProjectDocument)) == 0


def test_a_workspace_cannot_store_more_than_its_quota_and_nothing_is_kept_when_refused(
    customer, admin_client, configured_lead, docs, monkeypatch, db
):
    project = active_project(admin_client, configured_lead)
    first, second = pdf("one"), pdf("two")
    monkeypatch.setattr(get_settings(), "project_workspace_quota_bytes", len(first) + len(second) - 1)
    assert staff_upload(admin_client, project["id"], first).status_code == 201
    refused = staff_upload(admin_client, project["id"], second)
    assert refused.status_code == 413 and refused.json()["code"] == "workspace_quota_exceeded"
    assert client_upload(customer, project["id"], second).status_code == 413  # the customer side counts the same bytes
    assert len(stored_files(docs)) == 1
    assert db.scalar(select(func.count()).select_from(ProjectDocumentVersion)) == 1
    assert db.scalar(select(func.sum(ProjectDocumentVersion.size_bytes))) == len(first)
    monkeypatch.setattr(get_settings(), "project_workspace_quota_bytes", 10 * len(first) + 10 * len(second))
    assert staff_upload(admin_client, project["id"], second).status_code == 201  # room again: accepted


@pytest.mark.parametrize(
    "filename",
    [
        "run.exe",
        "page.html",
        "image.svg",
        "script.js",
        "archive.zip",
        "macro.docm",
        "noextension",
        "a.pdf.exe",
        "..",
        ".pdf.",
        "shell.php",
    ],
)
def test_a_file_type_that_is_not_on_the_list_is_refused(admin_client, configured_lead, docs, filename):
    project = active_project(admin_client, configured_lead)
    response = staff_upload(admin_client, project["id"], pdf(), filename=filename)
    assert response.status_code == 422 and response.json()["code"] == "file_type_not_allowed", response.text
    assert stored_files(docs) == []


@pytest.mark.parametrize(
    ("filename", "data"),
    [
        ("fake.pdf", b"MZ\x90\x00 this is an executable"),
        ("fake.png", pdf()),
        ("fake.jpg", b"\x89PNG\r\n\x1a\n" + b"0" * 20),
        ("fake.webp", b"RIFF\x00\x00\x00\x00WAVE"),
        ("fake.docx", b"this is not a zip"),
        ("fake.docx", ooxml("xl/workbook.xml")),
        ("macro.docx", ooxml(extra=("word/vbaProject.bin",))),
        ("traversal.docx", ooxml(extra=("../evil.txt",))),
        ("nul.txt", b"hello\x00world"),
        ("latin.csv", "а,б\n".encode("cp1251")),
    ],
)
def test_a_file_whose_content_disagrees_with_its_name_is_refused(admin_client, configured_lead, docs, filename, data):
    project = active_project(admin_client, configured_lead)
    response = staff_upload(admin_client, project["id"], data, filename=filename)
    assert response.status_code == 422 and response.json()["code"] == "file_content_invalid", response.text
    assert stored_files(docs) == []


@pytest.mark.parametrize(
    ("filename", "data", "content_type"),
    [
        ("scan.png", b"\x89PNG\r\n\x1a\n" + b"0" * 20, "image/png"),
        ("photo.JPG", b"\xff\xd8\xff\xe0" + b"0" * 20, "image/jpeg"),
        ("pic.webp", b"RIFF\x04\x00\x00\x00WEBPVP8 ", "image/webp"),
        ("notes.txt", "Бележки за проекта\n".encode(), "text/plain"),
        ("readme.md", b"# Title\n", "text/markdown"),
        ("data.csv", b"a,b\n1,2\n", "text/csv"),
        ("offer.docx", ooxml(), "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
        ("sheet.xlsx", ooxml("xl/workbook.xml"), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
        (
            "deck.pptx",
            ooxml("ppt/presentation.xml"),
            "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        ),
    ],
)
def test_the_allowed_types_are_accepted_and_the_stored_type_comes_from_the_check(
    admin_client, configured_lead, docs, filename, data, content_type
):
    project = active_project(admin_client, configured_lead)
    response = staff_upload(admin_client, project["id"], data, filename=filename)
    assert response.status_code == 201, response.text
    assert response.json()["documents"][0]["versions"][0]["content_type"] == content_type


def test_the_request_shape_is_checked_too(admin_client, configured_lead, docs):
    project = active_project(admin_client, configured_lead)
    url = f"{ADMIN}/projects/{project['id']}/documents"
    assert (
        admin_client.post(
            url, content=pdf(), headers={**headers("a.pdf", "T", "design"), "content-type": "application/pdf"}
        ).status_code
        == 415
    )
    assert (
        admin_client.post(
            url,
            content=pdf(),
            headers={"content-type": OCTET, "x-document-title": "T", "x-document-category": "design"},
        ).status_code
        == 422
    )
    assert staff_upload(admin_client, project["id"], b"", filename="empty.pdf").status_code == 422
    assert staff_upload(admin_client, project["id"], category="secret").status_code == 422
    assert staff_upload(admin_client, project["id"], title="").status_code == 422
    assert staff_upload(admin_client, project["id"], title="<script>alert(1)</script>").status_code == 422
    assert stored_files(docs) == []


def test_a_file_name_is_cleaned_and_storage_keys_cannot_walk_out(admin_client, configured_lead, docs, tmp_path):
    project = active_project(admin_client, configured_lead)
    response = staff_upload(admin_client, project["id"], pdf(), filename="..\\..\\etc/pass\x00wd:*?.pdf")
    assert response.status_code == 201
    name = response.json()["documents"][0]["versions"][0]["filename"]
    assert "/" not in name and "\\" not in name and "\x00" not in name and name.endswith(".pdf")
    files = stored_files(docs)
    assert len(files) == 1 and docs.resolve() in files[0].resolve().parents
    assert all(len(part) == 32 for part in files[0].relative_to(docs).parts)  # random hex only, never the file name

    store = storage.LocalPrivateStorage(tmp_path / "root")
    for bad in (
        "../escape",
        "a/b/c",
        "/etc/passwd",
        "x" * 32,
        "../" * 3 + "z" * 32,
        "g" * 32 + "/" + "0" * 32 + "/" + "0" * 32,
    ):
        with pytest.raises(storage.StorageError):
            store.put(bad, [b"data"], max_bytes=10)
        with pytest.raises(storage.StorageError):
            list(store.open(bad))
        with pytest.raises(storage.StorageError):
            store.delete(bad)
    assert not (tmp_path / "escape").exists() and stored_files(tmp_path / "root") == []
    good = "0" * 32 + "/" + "1" * 32 + "/" + "2" * 32
    size, digest = store.put(good, [b"da", b"ta"], max_bytes=10)
    assert size == 4 and len(digest) == 64 and b"".join(store.open(good)) == b"data"
    with pytest.raises(storage.TooLarge):
        store.put("0" * 32 + "/" + "1" * 32 + "/" + "3" * 32, [b"x" * 11], max_bytes=10)
    assert [p.name for p in (tmp_path / "root").rglob("*") if p.is_file()] == ["2" * 32]  # no partial file left behind
    assert store.delete(good) is True and store.delete(good) is False


def test_customer_downloads_are_attachments_even_for_images(customer, admin_client, configured_lead, docs):
    project = active_project(admin_client, configured_lead)
    document = published_document(
        admin_client, project["id"], data=b"\x89PNG\r\n\x1a\n" + b"1" * 30, filename="logo.png"
    )
    response = customer.get(f"{API}/{project['id']}/documents/{document['id']}/versions/1/download")
    assert response.headers["content-type"] == "image/png" and response.headers["content-disposition"].startswith(
        "attachment"
    )


# --- Versions, duplicates and conflicts -------------------------------------------------------------------


def test_versions_are_numbered_and_a_stale_or_missing_expected_version_is_a_conflict(
    admin_client, configured_lead, docs, db
):
    project = active_project(admin_client, configured_lead)
    document = staff_upload(admin_client, project["id"], pdf("one")).json()["documents"][0]
    url = (project["id"], document["id"])
    missing = staff_version(admin_client, *url, pdf("two"))
    assert missing.status_code == 409 and missing.json()["code"] == "version_conflict"
    wrong = staff_version(admin_client, *url, pdf("two"), expected=5)
    assert wrong.status_code == 409 and wrong.json()["code"] == "version_conflict"
    second = staff_version(admin_client, *url, pdf("two"), expected=1, note="Втори вариант")
    assert second.status_code == 201
    assert [v["number"] for v in second.json()["documents"][0]["versions"]] == [1, 2]
    stale = staff_version(admin_client, *url, pdf("three"), expected=1)  # someone else already added version 2
    assert stale.status_code == 409 and stale.json()["code"] == "version_conflict"
    assert db.scalar(select(func.count()).select_from(ProjectDocumentVersion)) == 2
    assert len(stored_files(docs)) == 2  # the refused uploads left nothing behind


def test_the_same_bytes_again_change_nothing(admin_client, configured_lead, docs, db):
    project = active_project(admin_client, configured_lead)
    document = staff_upload(admin_client, project["id"], pdf("same")).json()["documents"][0]
    again = staff_version(admin_client, project["id"], document["id"], pdf("same"), expected=1)
    assert again.status_code == 200 and len(again.json()["documents"][0]["versions"]) == 1
    assert db.scalar(select(func.count()).select_from(ProjectDocumentVersion)) == 1 and len(stored_files(docs)) == 1


def test_a_new_version_must_come_from_the_same_side_and_the_limits_hold(
    customer, admin_client, configured_lead, docs, monkeypatch
):
    project = active_project(admin_client, configured_lead)
    team_doc = staff_upload(admin_client, project["id"]).json()["documents"][0]
    mine = client_upload(customer, project["id"], pdf("c")).json()["documents"][0]
    cross = customer.post(
        f"{API}/{project['id']}/documents/{team_doc['id']}/versions",
        content=pdf("x"),
        headers={**csrf(customer), **headers("a.pdf", expected=1)},
    )
    assert cross.status_code == 404  # a draft of the team is not even visible; and the origin rule below
    team_published = published_document(admin_client, project["id"], title="Публичен")
    cross = customer.post(
        f"{API}/{project['id']}/documents/{team_published['id']}/versions",
        content=pdf("x"),
        headers={**csrf(customer), **headers("a.pdf", expected=1)},
    )
    assert cross.status_code == 409 and cross.json()["code"] == "document_origin"
    staff_on_client = staff_version(admin_client, project["id"], mine["id"], pdf("y"), expected=1)
    assert staff_on_client.status_code == 409 and staff_on_client.json()["code"] == "document_origin"
    own = customer.post(
        f"{API}/{project['id']}/documents/{mine['id']}/versions",
        content=pdf("c2"),
        headers={**csrf(customer), **headers("brief2.pdf", expected=1)},
    )
    assert own.status_code == 201

    monkeypatch.setattr(get_settings(), "project_documents_per_project", 3)
    refused = staff_upload(admin_client, project["id"], pdf("z"), title="Още един")
    assert refused.status_code == 409 and refused.json()["code"] == "document_limit"
    monkeypatch.setattr(get_settings(), "project_versions_per_document", 2)
    full = staff_version(admin_client, project["id"], team_doc["id"], pdf("v2"), expected=1)
    assert full.status_code == 201
    over = staff_version(admin_client, project["id"], team_doc["id"], pdf("v3"), expected=2)
    assert over.status_code == 409 and over.json()["code"] == "version_limit"


def test_a_customer_uploads_a_brief_only_in_the_categories_open_to_them(customer, admin_client, configured_lead, docs):
    project = active_project(admin_client, configured_lead)
    refused = client_upload(customer, project["id"], pdf(), category="deliverable")
    assert refused.status_code == 422 and refused.json()["code"] == "category_not_allowed"
    ok = client_upload(customer, project["id"], pdf(), category="brief")
    assert ok.status_code == 201
    document = ok.json()["documents"][0]
    assert (
        document["origin"] == "client"
        and document["versions"][0]["state"] == "published"
        and document["versions"][0]["mine"] is True
    )
    # Staff see the customer's upload at once, labelled as the customer's.
    staff = staff_docs(admin_client, project["id"])[0]
    assert staff["origin"] == "client" and staff["versions"][0]["uploaded_by"] == "client"
    # The customer's own file downloads for the customer and for staff.
    assert customer.get(f"{API}/{project['id']}/documents/{document['id']}/versions/1/download").content == pdf()
    assert (
        admin_client.get(f"{ADMIN}/projects/{project['id']}/documents/{document['id']}/versions/1/download").content
        == pdf()
    )


# --- Scanning ---------------------------------------------------------------------------------------------


def test_nothing_reaches_the_customer_before_a_clean_scan_when_scanning_is_required(
    customer, admin_client, configured_lead, docs, monkeypatch
):
    monkeypatch.setattr(get_settings(), "project_upload_require_scan", True)
    project = active_project(admin_client, configured_lead)
    document = staff_upload(admin_client, project["id"]).json()["documents"][0]
    blocked = publish(admin_client, project["id"], document["id"])
    assert blocked.status_code == 409 and blocked.json()["code"] == "document_not_scanned"
    scan = f"{ADMIN}/projects/{project['id']}/documents/{document['id']}/versions/1/scan"
    assert admin_client.post(scan, json={"result": "clean"}).status_code == 200
    assert publish(admin_client, project["id"], document["id"]).status_code == 200
    assert customer.get(f"{API}/{project['id']}/documents/{document['id']}/versions/1/download").status_code == 200

    # A customer's own upload is published at once, yet nobody downloads it before it is scanned.
    theirs = client_upload(customer, project["id"], pdf("mine")).json()["documents"][-1]
    assert theirs["versions"][0]["downloadable"] is False
    blocked_download = customer.get(f"{API}/{project['id']}/documents/{theirs['id']}/versions/1/download")
    assert blocked_download.status_code == 409 and blocked_download.json()["code"] == "document_not_scanned"
    assert (
        admin_client.post(
            f"{ADMIN}/projects/{project['id']}/documents/{theirs['id']}/versions/1/scan", json={"result": "clean"}
        ).status_code
        == 200
    )
    assert customer.get(f"{API}/{project['id']}/documents/{theirs['id']}/versions/1/download").status_code == 200


def test_an_infected_file_is_withdrawn_and_nobody_downloads_it(customer, admin_client, configured_lead, docs):
    project = active_project(admin_client, configured_lead)
    document = published_document(admin_client, project["id"])
    request_approval(admin_client, project["id"], document["id"])
    scan = f"{ADMIN}/projects/{project['id']}/documents/{document['id']}/versions/1/scan"
    assert admin_client.post(scan, json={"result": "infected"}).status_code == 200
    version = staff_docs(admin_client, project["id"])[0]["versions"][0]
    assert (
        version["state"] == "withdrawn"
        and version["scan_status"] == "infected"
        and version["approval"]["state"] == "withdrawn"
    )
    assert customer.get(f"{API}/{project['id']}/documents/{document['id']}/versions/1/download").status_code == 404
    staff_download = admin_client.get(
        f"{ADMIN}/projects/{project['id']}/documents/{document['id']}/versions/1/download"
    )
    assert staff_download.status_code == 409 and staff_download.json()["code"] == "document_infected"
    refused = admin_client.post(scan, json={"result": "clean"})
    assert refused.status_code == 409 and refused.json()["code"] == "document_infected"


# --- Approvals --------------------------------------------------------------------------------------------


def test_an_approval_records_who_which_version_what_and_when_and_repeats_change_nothing(
    customer, admin_client, configured_lead, docs, db
):
    project = active_project(admin_client, configured_lead)
    document = published_document(admin_client, project["id"])
    first = request_approval(admin_client, project["id"], document["id"], message="Моля, одобрете макета")
    assert first.status_code == 201
    approval = first.json()["documents"][0]["versions"][0]["approval"]
    assert approval["state"] == "pending" and approval["message"] == "Моля, одобрете макета"
    again = request_approval(admin_client, project["id"], document["id"])
    assert again.status_code == 200 and again.json()["documents"][0]["versions"][0]["approval"]["id"] == approval["id"]
    assert db.scalar(select(func.count()).select_from(DocumentApproval)) == 1

    view = customer_docs(customer, project["id"])["documents"][0]["versions"][0]["approval"]
    assert view["id"] == approval["id"] and view["decided_by"] is None

    stale = decide(customer, project["id"], approval["id"], "approve", 2)
    assert stale.status_code == 409 and stale.json()["code"] == "version_conflict"
    done = decide(customer, project["id"], approval["id"], "approve", 1, comment="Изглежда добре")
    assert done.status_code == 200
    seen = done.json()["documents"][0]["versions"][0]["approval"]
    assert (
        seen["state"] == "approved"
        and seen["decided_by"] == "you"
        and seen["decision_note"] == "Изглежда добре"
        and seen["decided_at"]
    )

    row = db.get(DocumentApproval, approval["id"])
    db.refresh(row)
    account = db.scalar(select(CustomerAccount).where(CustomerAccount.email == CUSTOMER))
    version = db.scalar(select(ProjectDocumentVersion))
    assert (row.state, row.decided_by_account_id, row.version_id, row.project_id) == (
        "approved",
        account.id,
        version.id,
        db.scalar(select(CommercialProject.id)),
    )
    assert row.decided_at is not None

    events_before = db.scalar(select(func.count()).select_from(ProjectEvent).where(ProjectEvent.kind == "approval"))
    repeat = decide(customer, project["id"], approval["id"], "approve", 1)
    assert repeat.status_code == 200
    assert (
        db.scalar(select(func.count()).select_from(ProjectEvent).where(ProjectEvent.kind == "approval"))
        == events_before
    )
    contradiction = decide(customer, project["id"], approval["id"], "reject", 1, comment="Предумах се")
    assert contradiction.status_code == 409 and contradiction.json()["code"] == "approval_closed"
    db.refresh(row)
    assert row.state == "approved" and row.decision_note == "Изглежда добре"

    audit = db.scalars(select(AuditLog).where(AuditLog.action == "project_document.approval_decided")).all()
    assert (
        len(audit) == 1
        and audit[0].actor_label == f"account:{account.id}"
        and audit[0].details["decision"] == "approved"
    )
    history = customer.get(f"{API}/{project['id']}").json()["events"]
    assert any(e["kind"] == "approval" and e["meta"]["action"] == "approved" and e["mine"] for e in history)
    assert any(
        e["kind"] == "approval" and e["meta"]["action"] == "requested" and e["author"] == "team" for e in history
    )


def test_a_rejection_needs_a_reason_and_a_new_request_can_follow_it(customer, admin_client, configured_lead, docs):
    project = active_project(admin_client, configured_lead)
    document = published_document(admin_client, project["id"])
    approval = request_approval(admin_client, project["id"], document["id"]).json()["documents"][0]["versions"][0][
        "approval"
    ]
    bare = decide(customer, project["id"], approval["id"], "reject", 1)
    assert bare.status_code == 422 and bare.json()["code"] == "note_required"
    done = decide(customer, project["id"], approval["id"], "reject", 1, comment="Логото е твърде малко")
    assert done.status_code == 200 and done.json()["documents"][0]["versions"][0]["approval"]["state"] == "rejected"
    # The team publishes a corrected version and asks again, for version 2.
    assert staff_version(admin_client, project["id"], document["id"], pdf("v2"), expected=1).status_code == 201
    assert publish(admin_client, project["id"], document["id"], 2).status_code == 200
    second = request_approval(admin_client, project["id"], document["id"], 2)
    assert second.status_code == 201
    versions = second.json()["documents"][0]["versions"]
    assert versions[0]["approval"]["state"] == "rejected" and versions[1]["approval"]["state"] == "pending"


def test_a_newer_published_version_supersedes_an_open_request(customer, admin_client, configured_lead, docs):
    project = active_project(admin_client, configured_lead)
    document = published_document(admin_client, project["id"])
    approval = request_approval(admin_client, project["id"], document["id"]).json()["documents"][0]["versions"][0][
        "approval"
    ]
    assert staff_version(admin_client, project["id"], document["id"], pdf("v2"), expected=1).status_code == 201
    assert publish(admin_client, project["id"], document["id"], 2).status_code == 200
    superseded = decide(customer, project["id"], approval["id"], "approve", 1)
    assert superseded.status_code == 409 and superseded.json()["code"] == "approval_superseded"
    old = request_approval(admin_client, project["id"], document["id"], 1)
    assert old.status_code == 409 and old.json()["code"] == "version_not_current"
    staff = staff_docs(admin_client, project["id"])[0]["versions"][0]
    assert staff["approval"]["state"] == "superseded"


def test_withdrawing_a_request_a_version_or_a_document_closes_the_request(
    customer, admin_client, configured_lead, docs
):
    project = active_project(admin_client, configured_lead)
    document = published_document(admin_client, project["id"])
    approval = request_approval(admin_client, project["id"], document["id"]).json()["documents"][0]["versions"][0][
        "approval"
    ]
    withdrawn = admin_client.post(f"{ADMIN}/projects/{project['id']}/approvals/{approval['id']}/withdraw")
    assert (
        withdrawn.status_code == 200
        and withdrawn.json()["documents"][0]["versions"][0]["approval"]["state"] == "withdrawn"
    )
    assert (
        admin_client.post(f"{ADMIN}/projects/{project['id']}/approvals/{approval['id']}/withdraw").status_code == 200
    )  # a repeat
    closed = decide(customer, project["id"], approval["id"], "approve", 1)
    assert closed.status_code == 409 and closed.json()["code"] == "approval_closed"

    second = request_approval(admin_client, project["id"], document["id"]).json()["documents"][0]["versions"][0][
        "approval"
    ]
    assert admin_client.post(f"{ADMIN}/projects/{project['id']}/documents/{document['id']}/archive").status_code == 200
    assert admin_client.post(f"{ADMIN}/projects/{project['id']}/documents/{document['id']}/archive").status_code == 200
    assert decide(customer, project["id"], second["id"], "approve", 1).status_code == 409
    assert customer_docs(customer, project["id"])["documents"] == []
    assert customer.get(f"{API}/{project['id']}/documents/{document['id']}/versions/1/download").status_code == 404
    assert staff_version(admin_client, project["id"], document["id"], pdf("late"), expected=1).status_code == 409


def test_only_the_team_asks_and_only_for_the_latest_published_version(customer, admin_client, configured_lead, docs):
    project = active_project(admin_client, configured_lead)
    draft = staff_upload(admin_client, project["id"]).json()["documents"][0]
    refused = request_approval(admin_client, project["id"], draft["id"])
    assert refused.status_code == 409 and refused.json()["code"] == "version_not_current"
    theirs = client_upload(customer, project["id"], pdf("c")).json()["documents"][-1]
    refused = request_approval(admin_client, project["id"], theirs["id"])
    assert refused.status_code == 409 and refused.json()["code"] == "document_origin"
    for path in (f"{API}/{project['id']}/approvals", f"{API}/{project['id']}/approvals/{draft['id']}"):
        assert customer.post(path, json={}, headers=csrf(customer)).status_code in (404, 405)


def test_simultaneous_decisions_record_one_and_the_other_repeats_it(customer, admin_client, configured_lead, docs, db):
    from concurrent.futures import ThreadPoolExecutor

    project = active_project(admin_client, configured_lead)
    document = published_document(admin_client, project["id"])
    approval = request_approval(admin_client, project["id"], document["id"]).json()["documents"][0]["versions"][0][
        "approval"
    ]
    from app.main import app

    twin = TestClient(app)
    twin.cookies.update(customer.cookies)
    token = csrf(customer)

    def go(client):
        body = {"expected_version": 1, "decision": "approve"}
        return client.post(
            f"{API}/{project['id']}/approvals/{approval['id']}/decision", json=body, headers=token
        ).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        codes = list(pool.map(go, (customer, twin)))
    assert codes == [200, 200]
    assert (
        db.scalar(
            select(func.count())
            .select_from(ProjectEvent)
            .where(ProjectEvent.kind == "approval", ProjectEvent.author_kind == "client")
        )
        == 1
    )


# --- Feedback ---------------------------------------------------------------------------------------------


def test_feedback_is_per_version_without_identities_and_only_on_published_versions(
    customer, admin_client, configured_lead, docs, db
):
    project = active_project(admin_client, configured_lead)
    document = published_document(admin_client, project["id"])
    base = f"{API}/{project['id']}/documents/{document['id']}/comments"
    sent = customer.post(base, json={"version": 1, "body": "Може ли по-голям шрифт?"}, headers=csrf(customer))
    assert sent.status_code == 201
    reply = admin_client.post(
        f"{ADMIN}/projects/{project['id']}/documents/{document['id']}/comments",
        json={"version": 1, "body": "Да, ще го променим."},
    )
    assert reply.status_code == 201
    comments = customer_docs(customer, project["id"])["documents"][0]["comments"]
    assert [(c["author"], c["mine"], c["version"]) for c in comments] == [("client", True, 1), ("team", False, 1)]
    assert "@" not in str(comments)
    assert customer.post(base, json={"version": 9, "body": "Здравейте"}, headers=csrf(customer)).status_code == 404
    assert customer.post(base, json={"version": 1, "body": "<b>x</b>"}, headers=csrf(customer)).status_code == 422
    assert customer.post(base, json={"version": 1, "body": "ab"}, headers=csrf(customer)).status_code == 422
    draft = staff_upload(admin_client, project["id"], pdf("d"), title="Чернова").json()["documents"][-1]
    hidden = customer.post(
        f"{API}/{project['id']}/documents/{draft['id']}/comments",
        json={"version": 1, "body": "Здравейте"},
        headers=csrf(customer),
    )
    assert hidden.status_code == 404


# --- Access log, retention, privacy -----------------------------------------------------------------------


def test_every_download_and_upload_is_logged_without_file_names(customer, admin_client, configured_lead, docs, db):
    project = active_project(admin_client, configured_lead)
    document = published_document(admin_client, project["id"], filename="тайно-име.pdf")
    customer.get(f"{API}/{project['id']}/documents/{document['id']}/versions/1/download")
    admin_client.get(f"{ADMIN}/projects/{project['id']}/documents/{document['id']}/versions/1/download")
    rows = db.scalars(
        select(AuditLog).where(AuditLog.action.like("project_document.%")).order_by(AuditLog.created_at)
    ).all()
    actions = [r.action for r in rows]
    assert (
        actions.count("project_document.download") == 2
        and "project_document.upload" in actions
        and "project_document.publish" in actions
    )
    labels = {r.actor_label.split(":")[0] for r in rows if r.action == "project_document.download"}
    assert labels == {"account", "admin"}
    assert "тайно-име" not in str([r.details for r in rows]) and all(
        r.details["project"] == project["id"] for r in rows
    )


def test_retention_removes_the_bytes_but_keeps_the_records_and_waits_for_open_requests(
    customer, admin_client, configured_lead, docs, db
):
    project = active_project(admin_client, configured_lead)
    document = published_document(admin_client, project["id"])
    approval = request_approval(admin_client, project["id"], document["id"]).json()["documents"][0]["versions"][0][
        "approval"
    ]
    db.execute(text("UPDATE project_documents SET retain_until = now() - interval '1 day'"))
    db.commit()
    assert documents.purge_expired(db) == 0 and len(stored_files(docs)) == 1  # an open request keeps the file
    assert decide(customer, project["id"], approval["id"], "approve", 1).status_code == 200
    assert documents.purge_expired(db) == 1 and stored_files(docs) == []
    assert documents.purge_expired(db) == 0
    version = db.scalar(select(ProjectDocumentVersion))
    db.refresh(version)
    assert version.purged_at is not None and version.sha256 and version.filename  # the record stays
    gone = customer.get(f"{API}/{project['id']}/documents/{document['id']}/versions/1/download")
    assert gone.status_code == 410 and gone.json()["code"] == "document_purged"
    assert customer_docs(customer, project["id"])["documents"][0]["versions"][0]["downloadable"] is False
    assert db.scalar(select(func.count()).select_from(AuditLog).where(AuditLog.action == "project_document.purge")) == 1


def test_the_export_lists_the_account_s_own_activity_and_erasure_removes_its_text(
    customer, admin_client, configured_lead, docs, db
):
    project = active_project(admin_client, configured_lead)
    document = published_document(admin_client, project["id"])
    approval = request_approval(admin_client, project["id"], document["id"]).json()["documents"][0]["versions"][0][
        "approval"
    ]
    decide(customer, project["id"], approval["id"], "reject", 1, comment="Моля, друг цвят")
    customer.post(
        f"{API}/{project['id']}/documents/{document['id']}/comments",
        json={"version": 1, "body": "Лична забележка"},
        headers=csrf(customer),
    )
    client_upload(customer, project["id"], pdf("mine"), filename="мое-задание.pdf")
    account = db.scalar(select(CustomerAccount).where(CustomerAccount.email == CUSTOMER))
    export = compliance_service.build_export(db, account)["project_documents"]
    assert [u["file"] for u in export["uploads"]] == ["мое-задание.pdf"]
    assert [(d["decision"], d["note"]) for d in export["decisions"]] == [("rejected", "Моля, друг цвят")]
    assert [c["text"] for c in export["comments"]] == ["Лична забележка"]
    assert compliance_service.erase_account(db, account) == "anonymized"
    db.commit()
    db.expire_all()
    assert all(
        c.body == "[erased]" for c in db.scalars(select(DocumentComment).where(DocumentComment.author_kind == "client"))
    )
    assert db.scalar(select(DocumentApproval.decision_note)) in (None, "[erased]")


# --- Database rules and grants ----------------------------------------------------------------------------


def test_the_tables_hold_the_rules_and_the_grants(customer, admin_client, configured_lead, docs, db):
    project = active_project(admin_client, configured_lead)
    document = published_document(admin_client, project["id"])
    approval = request_approval(admin_client, project["id"], document["id"]).json()["documents"][0]["versions"][0][
        "approval"
    ]
    version = db.scalar(select(ProjectDocumentVersion))
    for statement in (
        "UPDATE document_approvals SET state = 'approved' WHERE id = :a",  # a decision needs its time
        "UPDATE document_approvals SET state = 'maybe' WHERE id = :a",
        "UPDATE project_documents SET category = 'secret'",
        "UPDATE project_documents SET origin = 'robot'",
        "UPDATE project_document_versions SET state = 'hidden'",
        "UPDATE project_document_versions SET scan_status = 'ok'",
        "UPDATE project_document_versions SET size_bytes = 0",
        "UPDATE project_document_versions SET sha256 = 'short'",
        "UPDATE project_document_versions SET number = 0",
        "UPDATE project_documents SET revision = 0",
    ):
        with pytest.raises(DBAPIError):
            db.execute(text(statement), {"a": approval["id"]})
        db.rollback()
    # Two open requests for one version, or a second version with the same number or key, cannot exist.
    with pytest.raises(IntegrityError):
        db.add(DocumentApproval(project_id=version.document_id, document_id=version.document_id, version_id=version.id))
        db.flush()
    db.rollback()
    with pytest.raises(IntegrityError):
        db.execute(
            text(
                "INSERT INTO project_document_versions (id, document_id, number, filename, content_type, size_bytes, sha256, storage_key, uploaded_by_kind)"
                " VALUES (gen_random_uuid(), :d, 1, 'x.pdf', 'application/pdf', 1, repeat('a', 64), 'k', 'staff')"
            ),
            {"d": version.document_id},
        )
    db.rollback()

    def may(role: str, table: str, privilege: str) -> bool:
        return db.scalar(text("SELECT has_table_privilege(:r, :t, :p)"), {"r": role, "t": table, "p": privilege})

    for table in ("project_documents", "project_document_versions", "document_approvals", "document_comments"):
        assert (
            may("acs_app_api", table, "SELECT")
            and may("acs_app_api", table, "INSERT")
            and may("acs_app_api", table, "UPDATE")
        )
        assert not may("acs_app_api", table, "DELETE")
        assert not may("acs_app_runtime", table, "SELECT")


# --- Upload transport: the request-size guard must agree with the upload limit (audit finding F-02) --------------

LARGE = 200 * 1024  # well above the 64 KiB cap of every JSON endpoint, well below PROJECT_UPLOAD_MAX_BYTES


def test_a_file_above_the_json_cap_but_within_the_upload_limit_is_accepted(
    customer, admin_client, configured_lead, docs, db
):
    """The global 64 KiB guard used to refuse every real document before the upload route could look at it."""
    project = active_project(admin_client, configured_lead)
    big = pdf() + b"x" * LARGE
    staff = staff_upload(admin_client, project["id"], big)
    assert staff.status_code == 201, staff.text
    assert client_upload(customer, project["id"], big, filename="brief.pdf").status_code == 201
    versions = db.scalars(select(ProjectDocumentVersion)).all()
    assert sorted(v.size_bytes for v in versions) == [len(big), len(big)]


def test_a_file_new_version_above_the_json_cap_is_accepted(customer, admin_client, configured_lead, docs):
    project = active_project(admin_client, configured_lead)
    document = staff_upload(admin_client, project["id"]).json()["documents"][-1]
    big = pdf("v2") + b"x" * LARGE
    response = staff_version(admin_client, project["id"], document["id"], big, expected=1)
    assert response.status_code == 201, response.text


def test_the_larger_cap_applies_to_the_upload_routes_only(customer, admin_client, configured_lead, docs):
    project = active_project(admin_client, configured_lead)
    document = staff_upload(admin_client, project["id"]).json()["documents"][-1]
    # Same size, same project, but a JSON route and a non-octet-stream body: the 64 KiB guard still answers.
    oversized_json = admin_client.post(
        f"{ADMIN}/projects/{project['id']}/documents/{document['id']}/versions/1/publish",
        content=b"{" + b" " * LARGE + b"}",
        headers={"content-type": "application/json"},
    )
    assert oversized_json.status_code == 413 and oversized_json.json()["code"] == "payload_too_large"
    wrong_type = admin_client.post(
        f"{ADMIN}/projects/{project['id']}/documents",
        content=pdf() + b"x" * LARGE,
        headers={**headers("a.pdf", "T", "design"), "content-type": "application/pdf"},
    )
    assert wrong_type.status_code == 413 and wrong_type.json()["code"] == "payload_too_large"
    # And a GET with a body, or any other method on the upload path, gets no allowance.
    patched = admin_client.patch(
        f"{ADMIN}/projects/{project['id']}/documents", content=b"x" * LARGE, headers={"content-type": OCTET}
    )
    assert patched.status_code in (404, 405, 413)


def test_the_upload_cap_is_not_granted_while_uploads_are_off(
    customer, admin_client, configured_lead, docs, monkeypatch
):
    project = active_project(admin_client, configured_lead)
    monkeypatch.setattr(get_settings(), "project_uploads_enabled", False)
    response = staff_upload(admin_client, project["id"], pdf() + b"x" * LARGE)
    assert response.status_code == 413 and response.json()["code"] == "payload_too_large"


# --- Changed since the last review -----------------------------------------------------------------------


def review(client, project_id, document_id, version, extra=None):
    return client.post(
        f"{API}/{project_id}/documents/{document_id}/review",
        json={"version": version},
        headers={**csrf(client), **(extra or {})},
    )


def since(client, project_id, extra=None) -> dict:
    return customer_docs(client, project_id, extra)["documents"][0]["since_review"]


def next_version(admin_client, project_id, document_id, number, data, filename="plan.pdf", note=None) -> None:
    response = staff_version(admin_client, project_id, document_id, data, filename, expected=number - 1, note=note)
    assert response.status_code == 201, response.text
    assert publish(admin_client, project_id, document_id, number).status_code == 200


def test_what_changed_since_the_last_review_in_words_a_person_can_check(
    customer, admin_client, configured_lead, docs, db
):
    project = active_project(admin_client, configured_lead)
    document = published_document(admin_client, project["id"])
    first = since(customer, project["id"])
    assert first["reviewed_version"] is None and first["up_to_date"] is False
    assert [v["number"] for v in first["new_versions"]] == [1] and first["compared_with"] is None
    marked = review(customer, project["id"], document["id"], 1)
    assert marked.status_code == 200 and marked.json()["documents"][0]["since_review"]["up_to_date"] is True
    assert review(customer, project["id"], document["id"], 1).status_code == 200  # a repeat changes nothing
    assert db.scalar(select(func.count()).select_from(DocumentReview)) == 1
    assert (
        db.scalar(select(func.count()).select_from(AuditLog).where(AuditLog.action == "project_document.reviewed")) == 1
    )

    next_version(admin_client, project["id"], document["id"], 2, pdf("bb"), note="Сменени са цветовете на бутоните")
    next_version(admin_client, project["id"], document["id"], 3, pdf("cccc"), filename="plan-final.pdf")
    admin_client.post(
        f"{ADMIN}/projects/{project['id']}/documents/{document['id']}/comments",
        json={"version": 3, "body": "Вижте страница две."},
    )
    view = since(customer, project["id"])
    assert (view["reviewed_version"], view["current_version"], view["compared_with"]) == (1, 3, 1)
    assert view["up_to_date"] is False and view["same_content"] is False
    assert [(v["number"], v["note"]) for v in view["new_versions"]] == [
        (2, "Сменени са цветовете на бутоните"),
        (3, None),  # nothing was written, and nothing is invented
    ]
    assert view["file_name"] == {"before": "plan.pdf", "after": "plan-final.pdf"} and view["file_type"] is None
    assert view["file_size"] == {"before": len(pdf("a")), "after": len(pdf("cccc"))}
    assert view["new_team_comments"] == 1

    # A comment on a version that is already marked can be marked as read too.
    assert review(customer, project["id"], document["id"], 3).status_code == 200
    admin_client.post(
        f"{ADMIN}/projects/{project['id']}/documents/{document['id']}/comments",
        json={"version": 3, "body": "И още нещо за страница три."},
    )
    view = since(customer, project["id"])
    assert view["up_to_date"] is True and view["new_team_comments"] == 1
    assert review(customer, project["id"], document["id"], 3).status_code == 200
    assert since(customer, project["id"])["new_team_comments"] == 0


def test_an_old_version_cannot_be_marked_and_a_withdrawn_one_says_so(customer, admin_client, configured_lead, docs):
    project = active_project(admin_client, configured_lead)
    document = published_document(admin_client, project["id"])
    next_version(admin_client, project["id"], document["id"], 2, pdf("b"))
    old = review(customer, project["id"], document["id"], 1)
    assert old.status_code == 409 and old.json()["code"] == "version_conflict"
    assert review(customer, project["id"], document["id"], 9).status_code == 409
    assert review(customer, project["id"], document["id"], 0).status_code == 422
    assert since(customer, project["id"])["reviewed_version"] is None
    assert since(customer, project["id"])["compared_with"] == 1  # never marked: compared with the version before
    assert review(customer, project["id"], document["id"], 2).status_code == 200
    withdrawn = admin_client.post(f"{ADMIN}/projects/{project['id']}/documents/{document['id']}/versions/2/withdraw")
    assert withdrawn.status_code == 200
    view = since(customer, project["id"])
    assert view["reviewed_version_available"] is False and view["up_to_date"] is False and view["current_version"] == 1


def test_a_decision_marks_the_version_and_an_old_approval_does_not_cover_a_new_file(
    customer, admin_client, configured_lead, docs
):
    project = active_project(admin_client, configured_lead)
    document = published_document(admin_client, project["id"])
    approval = request_approval(admin_client, project["id"], document["id"]).json()["documents"][0]["versions"][0][
        "approval"
    ]
    assert decide(customer, project["id"], approval["id"], "approve", 1).status_code == 200
    assert since(customer, project["id"])["up_to_date"] is True
    next_version(admin_client, project["id"], document["id"], 2, pdf("b"))
    view = since(customer, project["id"])
    assert view["up_to_date"] is False and view["approved_version"] == 1


def test_the_overview_and_the_document_agree_on_what_is_new_for_a_member(customer, admin_client, configured_lead, docs):
    """The member's own upload is not news to them, neither in the count nor beside the document."""

    def seen() -> tuple[int, bool]:
        counts = customer.get(f"{API}/{project['id']}").json()["overview"]["documents"]
        return counts["changed_since_review"], since(customer, project["id"])["up_to_date"]

    project = active_project(admin_client, configured_lead)
    mine = client_upload(customer, project["id"], pdf("c")).json()["documents"][0]
    assert review(customer, project["id"], mine["id"], 1).status_code == 200
    own = customer.post(
        f"{API}/{project['id']}/documents/{mine['id']}/versions",
        content=pdf("c2"),
        headers={**csrf(customer), **headers("brief2.pdf", expected=1)},
    )
    assert own.status_code == 201, own.text
    assert since(customer, project["id"])["reviewed_version"] == 1
    assert seen() == (0, True)


def test_a_version_of_the_team_after_the_review_is_counted(customer, admin_client, configured_lead, docs):
    project = active_project(admin_client, configured_lead)
    document = published_document(admin_client, project["id"])
    assert review(customer, project["id"], document["id"], 1).status_code == 200
    next_version(admin_client, project["id"], document["id"], 2, pdf("b"))
    counts = customer.get(f"{API}/{project['id']}").json()["overview"]["documents"]
    assert counts["changed_since_review"] == 1 and since(customer, project["id"])["up_to_date"] is False


def test_the_reading_mark_is_personal_and_reviews_stay_inside_the_organisation(
    customer, admin_client, configured_lead, docs, inbox, db
):
    project = active_project(admin_client, configured_lead)
    document = published_document(admin_client, project["id"])
    workspace = db.scalar(select(CustomerWorkspace))
    member = another_customer(inbox, "member@example.com")
    stranger = another_customer(inbox, "stranger@example.com")
    account = db.scalar(select(CustomerAccount).where(CustomerAccount.email == "member@example.com"))
    db.add(WorkspaceMember(workspace_id=workspace.id, account_id=account.id, role="member"))
    db.commit()
    header = {"X-Workspace": str(workspace.id)}
    assert review(member, project["id"], document["id"], 1, header).status_code == 200
    assert since(member, project["id"], header)["up_to_date"] is True
    assert since(customer, project["id"])["reviewed_version"] is None  # someone else's mark is not shown as mine
    foreign = review(stranger, project["id"], document["id"], 1)
    missing = review(customer, project["id"], str(uuid.uuid4()), 1)
    assert foreign.status_code == missing.status_code == 404
    db.execute(text("DELETE FROM workspace_members WHERE account_id = :a"), {"a": account.id})
    db.commit()
    download = f"{API}/{project['id']}/documents/{document['id']}/versions/1/download"
    assert member.get(download, headers=header).status_code == 404
    assert review(member, project["id"], document["id"], 1, header).status_code == 404


def test_the_same_download_after_another_person_signs_in_is_refused(
    customer, admin_client, configured_lead, docs, inbox
):
    project = active_project(admin_client, configured_lead)
    document = published_document(admin_client, project["id"])
    path = f"{API}/{project['id']}/documents/{document['id']}/versions/1/download"
    first = customer.get(path)
    assert first.status_code == 200 and first.headers["cache-control"] == "no-store"
    another_customer(inbox, "second@example.com")
    assert customer.post("/api/accounts/logout", headers=csrf(customer)).status_code == 204
    assert customer.get(path).status_code == 401
    login = customer.post("/api/accounts/login", json={"email": "second@example.com", "password": PASSWORD})
    assert login.status_code == 200
    again = customer.get(path)
    assert again.status_code == 404 and b"%PDF" not in again.content


# --- Results and acceptance criteria --------------------------------------------------------------------


CRITERIA = ["Сайтът се отваря на телефон.", "Формата изпраща запитване."]


def delivered_project(customer, admin_client, lead, *steps) -> dict:
    return with_quotation(
        customer, admin_client, lead, *(steps or ACTIVE), content={**COMPLETE, "acceptance_criteria": CRITERIA}
    )


def link_results(admin_client, project, links):
    return admin_client.put(
        f"{ADMIN}/projects/{project['id']}/results", json={"expected_revision": project["revision"], "links": links}
    )


def test_each_criterion_shows_its_results_and_how_far_they_are(customer, admin_client, configured_lead, docs):
    def seen() -> list[dict]:
        return customer.get(f"{API}/{project['id']}").json()["results"]

    project = delivered_project(customer, admin_client, configured_lead)
    assert [(r["text"], r["state"], r["links"]) for r in seen()] == [(text, "none", []) for text in CRITERIA]
    document = published_document(admin_client, project["id"])
    project = admin_client.put(
        f"{ADMIN}/projects/{project['id']}/milestones",
        json={
            "expected_revision": staff_get(admin_client, project["id"])["revision"],
            "milestones": [{"title": "Форма", "status": "in_progress"}],
        },
    ).json()
    saved = link_results(
        admin_client,
        project,
        [
            {"criterion": 0, "document_id": document["id"]},
            {"criterion": 0, "document_id": document["id"]},  # the same link twice is one link
            {"criterion": 1, "milestone_id": project["milestones"][0]["id"]},
        ],
    )
    assert saved.status_code == 200, saved.text
    assert [(r["state"], len(r["links"])) for r in seen()] == [("delivered", 1), ("in_progress", 1)]
    approval = request_approval(admin_client, project["id"], document["id"]).json()["documents"][0]["versions"][0][
        "approval"
    ]
    assert seen()[0]["state"] == "waiting"
    decide(customer, project["id"], approval["id"], "reject", 1, comment="Менюто не се отваря.")
    assert seen()[0]["state"] == "changes_requested"
    next_version(admin_client, project["id"], document["id"], 2, pdf("fixed"), note="Менюто е поправено")
    assert seen()[0]["state"] == "delivered"  # the refusal was about version 1
    approval = request_approval(admin_client, project["id"], document["id"], 2).json()["documents"][0]["versions"][1][
        "approval"
    ]
    decide(customer, project["id"], approval["id"], "approve", 2)
    assert (seen()[0]["state"], seen()[0]["links"][0]["version"]) == ("accepted", 2)
    assert customer.get(f"{API}/{project['id']}").json()["overview"]["last_confirmed"]["kind"] == "document"


def test_a_missing_document_is_named_as_missing_and_never_by_title(
    customer, admin_client, configured_lead, docs, monkeypatch
):
    project = delivered_project(customer, admin_client, configured_lead)
    document = published_document(admin_client, project["id"], title="Поверителен план")
    project = staff_get(admin_client, project["id"])
    assert link_results(admin_client, project, [{"criterion": 0, "document_id": document["id"]}]).status_code == 200
    archive = admin_client.post(f"{ADMIN}/projects/{project['id']}/documents/{document['id']}/archive")
    assert archive.status_code == 200
    mine = customer.get(f"{API}/{project['id']}")
    result = mine.json()["results"][0]
    assert result["state"] == "unavailable" and result["links"][0]["title"] is None
    staff = staff_get(admin_client, project["id"])
    assert staff["results"][0]["links"][0]["title"] == "Поверителен план"
    # An archived document cannot be linked again, and with the module off nothing points to documents.
    refused = link_results(admin_client, staff, [{"criterion": 0, "document_id": document["id"]}])
    assert refused.status_code == 422 and refused.json()["code"] == "document_unknown"
    monkeypatch.setattr(get_settings(), "project_documents_enabled", False)
    off = customer.get(f"{API}/{project['id']}").json()
    assert off["results"][0]["links"] == [] and off["overview"]["documents"] is None


def test_results_are_checked_against_the_accepted_scope_and_the_same_project(
    customer, admin_client, configured_lead, docs
):
    project = delivered_project(customer, admin_client, configured_lead)
    other = with_quotation(customer, admin_client, configured_lead, *ACTIVE, title="Друг проект")
    foreign = published_document(admin_client, other["id"])
    for links, code in (
        ([{"criterion": 2, "document_id": foreign["id"]}], "criterion_unknown"),
        ([{"criterion": 0, "document_id": foreign["id"]}], "document_unknown"),
        ([{"criterion": 0, "milestone_id": str(uuid.uuid4())}], "milestone_unknown"),
        ([{"criterion": 0}], None),
        ([{"criterion": 0, "document_id": foreign["id"], "milestone_id": str(uuid.uuid4())}], None),
    ):
        response = link_results(admin_client, project, links)
        assert response.status_code == 422, links
        if code:
            assert response.json()["code"] == code
    assert link_results(admin_client, project, []).status_code == 200
    stale = link_results(admin_client, project, [])
    assert stale.status_code == 409 and stale.json()["code"] == "project_stale"


# --- Scope changes ---------------------------------------------------------------------------------------


CHANGE = {
    "title": "Втори език",
    "reason": "Клиентът продава и в чужбина.",
    "scope_impact": "Превод на всички страници и формата.",
    "price_kind": "increase",
    "price_amount": "350.50",
    "time_kind": "longer",
    "time_days": 10,
}


@pytest.fixture
def changes(docs, monkeypatch):
    monkeypatch.setattr(get_settings(), "project_changes_enabled", True)


def new_change(admin_client, project, **overrides):
    return admin_client.post(f"{ADMIN}/projects/{project['id']}/changes", json={**CHANGE, **overrides})


def change_step(admin_client, project, change, step):
    return admin_client.post(
        f"{ADMIN}/projects/{project['id']}/changes/{change['id']}/{step}",
        json={"expected_revision": change["revision"]},
    )


def answer(client, project, change, decision, note=None, extra=None):
    return client.post(
        f"{API}/{project['id']}/changes/{change['id']}/decision",
        json={
            "expected_revision": change["revision"],
            "decision": decision,
            **({"note": note} if note is not None else {}),
        },
        headers={**csrf(client), **(extra or {})},
    )


def proposed_change(admin_client, project, **overrides) -> dict:
    draft = new_change(admin_client, project, **overrides).json()["changes"][-1]
    response = change_step(admin_client, project, draft, "propose")
    assert response.status_code == 200, response.text
    return response.json()["changes"][-1]


def offer_state(db, project) -> tuple:
    db.expire_all()
    quotation = db.execute(
        text(
            "SELECT to_jsonb(q) FROM quotations q JOIN commercial_projects p ON p.quotation_id = q.id WHERE p.id = :i"
        ),
        {"i": project["id"]},
    ).scalar_one()
    versions = db.execute(text("SELECT jsonb_agg(v ORDER BY v.id) FROM lead_proposal_versions v")).scalar_one()
    scope = db.execute(
        text("SELECT scope, scope_version, quotation_id FROM commercial_projects WHERE id = :i"), {"i": project["id"]}
    ).one()
    return quotation, versions, tuple(scope)


def test_a_scope_change_shows_its_effect_and_leaves_the_accepted_offer_as_it_is(
    customer, admin_client, configured_lead, changes, db
):
    project = delivered_project(customer, admin_client, configured_lead)
    before = offer_state(db, project)
    asked = customer.post(
        f"{API}/{project['id']}/requests",
        json={"kind": "change_request", "body": "Искаме и английска версия."},
        headers=csrf(customer),
    ).json()
    request_id = next(e["id"] for e in asked["events"] if e["kind"] == "change_request")
    draft = new_change(admin_client, project, request_id=request_id)
    assert draft.status_code == 201, draft.text
    assert new_change(admin_client, project).status_code == 200  # the same title again is the same change
    assert customer.get(f"{API}/{project['id']}").json()["changes"] == []  # a draft is staff's only
    change = draft.json()["changes"][0]
    assert answer(customer, project, change, "agree").status_code == 404

    change = change_step(admin_client, project, change, "propose").json()["changes"][0]
    view = customer.get(f"{API}/{project['id']}").json()
    shown = view["changes"][0]
    assert (shown["price_kind"], shown["price_amount"], shown["currency"]) == ("increase", "350.50", "EUR")
    assert (shown["time_kind"], shown["time_days"], shown["scope_impact"]) == ("longer", 10, CHANGE["scope_impact"])
    assert shown["state"] == "proposed" and shown["can_decide"] is True and "request_id" not in shown
    assert next(e for e in view["events"] if e["id"] == request_id)["state"] == "answered"
    assert ("decide_change", "Втори език") in [(i["kind"], i["title"]) for i in view["overview"]["expected_from_you"]]

    agreed = answer(customer, project, shown, "agree")
    assert agreed.status_code == 200, agreed.text
    done = agreed.json()["changes"][0]
    assert done["state"] == "agreed" and done["decided_by"] == "you" and done["can_decide"] is False
    assert agreed.json()["scope"] == view["scope"] and agreed.json()["scope_version"] == view["scope_version"]
    assert offer_state(db, project) == before  # the quotation, the proposal versions and the scope copy did not move
    assert answer(customer, project, shown, "agree").status_code == 200  # a repeat returns the recorded answer
    contrary = answer(customer, project, shown, "decline", "Размислихме.")
    assert contrary.status_code == 409 and contrary.json()["code"] == "change_closed"
    assert db.scalar(select(func.count()).select_from(AuditLog).where(AuditLog.action == "project.change_decided")) == 1


def test_a_change_is_not_answered_on_a_completed_project_and_waits_for_the_maintenance(
    customer, admin_client, configured_lead, changes
):
    def seen() -> tuple[bool, bool]:
        view = customer.get(f"{API}/{project['id']}").json()
        expected = {item["kind"] for item in view["overview"]["expected_from_you"]}
        return next(c for c in view["changes"] if c["id"] == change["id"])["can_decide"], "decide_change" in expected

    project = delivered_project(customer, admin_client, configured_lead)
    early = proposed_change(admin_client, project, title="Платежен модул")
    assert answer(customer, project, early, "agree").status_code == 200
    change = proposed_change(admin_client, project)
    for step, note in (("client_review", "Готово за преглед."), ("completed", "Прието по телефона.")):
        assert seen() == (True, True), step
        moved = move(admin_client, staff_get(admin_client, project["id"]), step, note)
        assert moved.status_code == 200, moved.text
    assert seen() == (False, False)
    for decision, note in (("agree", None), ("decline", "Вече не е нужно.")):
        refused = answer(customer, project, change, decision, note)
        assert refused.status_code == 409 and refused.json()["code"] == "change_not_allowed", decision
    assert staff_get(admin_client, project["id"])["changes"][-1]["state"] == "proposed"
    # The answer given before the completion can still be repeated: it changes nothing.
    assert answer(customer, project, early, "agree").status_code == 200

    assert move(admin_client, staff_get(admin_client, project["id"]), "maintenance").status_code == 200
    assert seen() == (True, True)
    agreed = answer(customer, project, change, "agree")
    assert agreed.status_code == 200 and agreed.json()["changes"][-1]["state"] == "agreed"


def test_a_refused_change_needs_a_reason_and_stays_on_record(customer, admin_client, configured_lead, changes, db):
    project = delivered_project(customer, admin_client, configured_lead)
    change = proposed_change(admin_client, project)
    for note in (None, "", " a "):
        response = answer(customer, project, change, "decline", note)
        assert response.status_code == 422 and response.json()["code"] == "note_required", note
    declined = answer(customer, project, change, "decline", "Извън бюджета ни.")
    assert declined.status_code == 200 and declined.json()["changes"][0]["decision_note"] == "Извън бюджета ни."
    late = change_step(admin_client, project, declined.json()["changes"][0], "withdraw")
    assert late.status_code == 409 and late.json()["code"] == "change_closed"
    # A new proposal with the same title is a new change; the refusal stays readable.
    second = proposed_change(admin_client, project, price_kind="none", price_amount=None)
    assert second["number"] == 2
    states = [c["state"] for c in customer.get(f"{API}/{project['id']}").json()["changes"]]
    assert states == ["declined", "proposed"]


def test_concurrent_edits_and_answers_of_a_change_have_one_winner(customer, admin_client, configured_lead, changes, db):
    project = delivered_project(customer, admin_client, configured_lead)
    draft = new_change(admin_client, project).json()["changes"][0]
    path = f"{ADMIN}/projects/{project['id']}/changes/{draft['id']}"
    edit = {**CHANGE, "expected_revision": draft["revision"], "time_days": 5}
    assert admin_client.put(path, json=edit).status_code == 200
    stale = admin_client.put(path, json={**edit, "time_days": 7})
    assert stale.status_code == 409 and stale.json()["code"] == "change_stale"
    draft = staff_get(admin_client, project["id"])["changes"][0]
    change = change_step(admin_client, project, draft, "propose").json()["changes"][0]
    assert change["time_days"] == 5
    locked = admin_client.put(path, json={**edit, "expected_revision": change["revision"]})
    assert locked.status_code == 409 and locked.json()["code"] == "change_locked"

    def act(which):
        if which == "withdraw":
            return change_step(admin_client, project, change, "withdraw").status_code
        return answer(customer, project, change, "agree").status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        codes = list(pool.map(act, ("withdraw", "agree")))
    assert sorted(codes) == [200, 409]
    final = staff_get(admin_client, project["id"])["changes"][0]["state"]
    assert final == ("withdrawn" if codes[0] == 200 else "agreed")


def test_only_the_owner_and_billing_answer_a_change_and_a_removed_member_cannot(
    customer, admin_client, configured_lead, changes, inbox, db
):
    project = delivered_project(customer, admin_client, configured_lead)
    change = proposed_change(admin_client, project)
    workspace = db.scalar(select(CustomerWorkspace))
    people = {role: another_customer(inbox, f"{role}@example.com") for role in ("member", "billing", "stranger")}
    ids = {}
    for role in ("member", "billing"):
        account = db.scalar(select(CustomerAccount).where(CustomerAccount.email == f"{role}@example.com"))
        ids[role] = account.id
        db.add(WorkspaceMember(workspace_id=workspace.id, account_id=account.id, role=role))
    db.commit()
    header = {"X-Workspace": str(workspace.id)}
    seen = people["member"].get(f"{API}/{project['id']}", headers=header).json()["changes"][0]
    assert seen["can_decide"] is False
    refused = answer(people["member"], project, change, "agree", extra=header)
    assert refused.status_code == 403 and refused.json()["code"] == "role_not_allowed"
    assert answer(people["stranger"], project, change, "agree").status_code == 404
    assert answer(people["stranger"], project, change, "agree", extra=header).status_code == 404
    db.execute(text("DELETE FROM workspace_members WHERE account_id = :a"), {"a": ids["billing"]})
    db.commit()
    assert answer(people["billing"], project, change, "agree", extra=header).status_code == 404
    assert staff_get(admin_client, project["id"])["changes"][0]["state"] == "proposed"


@pytest.mark.parametrize(
    "body",
    [
        {"price_amount": None},
        {"price_kind": "none"},
        {"price_amount": "0"},
        {"price_amount": "10.555"},
        {"time_days": None},
        {"time_kind": "unknown"},
        {"scope_impact": ""},
        {"title": "<b>x</b>"},
        {"state": "agreed"},
    ],
)
def test_a_change_must_state_its_effect_consistently(customer, admin_client, configured_lead, changes, body):
    project = delivered_project(customer, admin_client, configured_lead)
    assert new_change(admin_client, project, **body).status_code == 422


def test_a_change_needs_an_approved_unfinished_scope_and_a_request_of_the_same_project(
    customer, admin_client, configured_lead, changes
):
    early = delivered_project(customer, admin_client, configured_lead, "quotation", "awaiting_approval")
    refused = new_change(admin_client, early)
    assert refused.status_code == 409 and refused.json()["code"] == "change_not_allowed"
    project = with_quotation(customer, admin_client, configured_lead, *ACTIVE, title="Друг проект")
    foreign = customer.post(
        f"{API}/{early['id']}/requests",
        json={"kind": "change_request", "body": "Нещо друго."},
        headers=csrf(customer),
    ).json()
    request_id = next(e["id"] for e in foreign["events"] if e["kind"] == "change_request")
    assert new_change(admin_client, project, request_id=request_id).json()["code"] == "request_not_found"


def test_changes_are_off_by_default_and_production_refuses_them_until_the_wording_is_approved(
    customer, admin_client, configured_lead, docs, monkeypatch
):
    assert Settings.model_fields["project_changes_enabled"].default is False
    project = delivered_project(customer, admin_client, configured_lead)
    assert new_change(admin_client, project).status_code == 404
    fake = {"id": str(uuid.uuid4()), "revision": 1}
    assert answer(customer, project, fake, "agree").status_code == 404
    assert customer.get(f"{API}/{project['id']}").json()["changes"] is None
    assert staff_get(admin_client, project["id"])["changes"] is None
    with pytest.raises(ValidationError, match="BLOCKER-COM-ACCEPT-01"):
        _production(project_changes_enabled=True)
    with pytest.raises(ValidationError, match="PROJECT_CHANGES_ENABLED needs COMMERCIAL_PROJECTS_ENABLED"):
        _production(project_changes_enabled=True)


# --- Handover --------------------------------------------------------------------------------------------


def handover_items(**overrides) -> list[dict]:
    return [
        {"key": key, "state": "handed_over", "holder": "client", "note": "", **overrides.get(key, {})}
        for key in HANDOVER_KEYS
    ]


def save_handover(admin_client, project, items):
    return admin_client.put(
        f"{ADMIN}/projects/{project['id']}/handover", json={"expected_revision": project["revision"], "items": items}
    )


def publish_handover(admin_client, project, published=True):
    return admin_client.post(
        f"{ADMIN}/projects/{project['id']}/handover/publication",
        json={"expected_revision": project["revision"], "published": published},
    )


def test_the_handover_list_is_complete_published_by_staff_and_readable(customer, admin_client, configured_lead, docs):
    project = delivered_project(customer, admin_client, configured_lead)
    manual = published_document(admin_client, project["id"], title="Ръководство")
    project = staff_get(admin_client, project["id"])
    assert [i["key"] for i in project["handover"]["items"]] == list(HANDOVER_KEYS)
    assert project["handover"]["blocking"] == list(HANDOVER_KEYS)
    items = handover_items(
        instructions={"document_id": manual["id"], "note": "Как се добавя новина."},
        limitations={"state": "pending", "note": "Плащането с карта още не е включено."},
        support_owner={"holder": "studio", "state": "ready", "internal_note": "Свободен капацитет от март."},
    )
    project = save_handover(admin_client, project, items).json()
    early = publish_handover(admin_client, project)
    assert early.status_code == 409 and early.json()["code"] == "handover_too_early"
    assert customer.get(f"{API}/{project['id']}").json()["handover"] is None
    project = move(admin_client, project, "client_review", "Готово.").json()
    shown = publish_handover(admin_client, project)
    assert shown.status_code == 200, shown.text
    assert publish_handover(admin_client, project).status_code == 200  # a repeat changes nothing
    answer_ = customer.get(f"{API}/{project['id']}")
    view = answer_.json()["handover"]
    assert "Свободен капацитет" not in answer_.text and "internal_note" not in answer_.text
    assert [i["key"] for i in view["items"]] == list(HANDOVER_KEYS)
    by_key = {i["key"]: i for i in view["items"]}
    assert by_key["instructions"]["document"] == {"id": manual["id"], "title": "Ръководство"}
    assert by_key["limitations"]["state"] == "pending" and by_key["limitations"]["note"]
    # A published list cannot be saved incomplete, and a document that is gone leaves no link.
    project = shown.json()
    broken = save_handover(admin_client, project, handover_items(code={"state": "pending"}))
    assert broken.status_code == 422 and broken.json()["code"] == "handover_incomplete"
    admin_client.post(f"{ADMIN}/projects/{project['id']}/documents/{manual['id']}/archive")
    items = {i["key"]: i for i in customer.get(f"{API}/{project['id']}").json()["handover"]["items"]}
    assert items["instructions"]["document"] is None
    hidden = publish_handover(admin_client, staff_get(admin_client, project["id"]), False)
    assert hidden.status_code == 200 and customer.get(f"{API}/{project['id']}").json()["handover"] is None


@pytest.mark.parametrize(
    "text_",
    [
        "Парола: abc",
        "password=hunter2",
        "Паролата е tajna2026",
        "PIN: 4821",
        "https://admin:tajna@example.com/wp-admin",
        "Ключ: 9f8e7d",
        "sk-ant-abcdefghijklmnopqrstuv",
    ],
)
@pytest.mark.parametrize("field", ["note", "internal_note"])
def test_the_handover_list_refuses_credentials(customer, admin_client, configured_lead, docs, db, text_, field):
    project = delivered_project(customer, admin_client, configured_lead)
    refused = save_handover(admin_client, project, handover_items(access={field: text_}))
    assert refused.status_code == 422
    assert db.scalar(select(func.count()).select_from(ProjectHandoverItem)) == 0


@pytest.mark.parametrize(
    "text_",
    ["Паролите са сменени от клиента.", "Ключът е предаден на ръка.", "Достъпът е в мениджъра на пароли на фирмата."],
)
def test_a_status_about_access_is_not_mistaken_for_a_credential(text_):
    assert without_credentials(text_) == text_


def test_the_handover_list_needs_every_line_once_and_a_document_of_the_project(
    customer, admin_client, configured_lead, docs
):
    project = delivered_project(customer, admin_client, configured_lead)
    assert save_handover(admin_client, project, handover_items()[:-1]).status_code == 422
    twice = [*handover_items()[:-1], handover_items()[0]]
    assert save_handover(admin_client, project, twice).status_code == 422
    foreign = save_handover(admin_client, project, handover_items(tests={"document_id": str(uuid.uuid4())}))
    assert foreign.status_code == 422 and foreign.json()["code"] == "document_unknown"
    assert save_handover(admin_client, project, handover_items()).status_code == 200
    assert save_handover(admin_client, project, handover_items()).json()["code"] == "project_stale"


# --- Data rights, roles and grants of the new records ---------------------------------------------------


def test_export_and_erasure_cover_reading_marks_and_answers_to_changes(
    customer, admin_client, configured_lead, changes, db
):
    project = delivered_project(customer, admin_client, configured_lead)
    document = published_document(admin_client, project["id"])
    review(customer, project["id"], document["id"], 1)
    answer(customer, project, proposed_change(admin_client, project), "decline", "Личен мотив")
    account = db.scalar(select(CustomerAccount).where(CustomerAccount.email == CUSTOMER))
    export = compliance_service.build_export(db, account)
    assert [(r["document"], r["version"]) for r in export["project_documents"]["reviews"]] == [("Дизайн на сайта", 1)]
    answers = export["commercial_projects"][0]["your_change_answers"]
    assert [(a["change"], a["answer"], a["note"]) for a in answers] == [("Втори език", "declined", "Личен мотив")]
    assert compliance_service.erase_account(db, account) == "anonymized"
    db.commit()
    db.expire_all()
    assert db.scalar(select(func.count()).select_from(DocumentReview)) == 0
    assert db.scalar(select(ProjectChange.decision_note)) == "[erased]"
    assert "Личен мотив" not in admin_client.get(f"{ADMIN}/projects/{project['id']}").text


def test_only_administrators_reach_the_delivery_routes_of_staff(customer, admin_client, configured_lead, changes, db):
    project = delivered_project(customer, admin_client, configured_lead)
    for role in ("editor", "viewer"):
        staff = staff_client(db, f"delivery.{role}@example.com", role)
        assert link_results(staff, project, []).status_code == 403
        assert save_handover(staff, project, handover_items()).status_code == 403
        assert new_change(staff, project).status_code == 403


def test_the_new_tables_hold_the_rules_and_the_grants(customer, admin_client, configured_lead, changes, db):
    project = delivered_project(customer, admin_client, configured_lead)
    proposed_change(admin_client, project)
    for statement in (
        "UPDATE project_changes SET state = 'agreed'",  # an answer needs its time
        "UPDATE project_changes SET price_amount = NULL",
        "UPDATE project_changes SET price_kind = 'none'",
        "UPDATE project_changes SET time_days = 0",
        "UPDATE project_milestones SET waiting_on = 'x'; INSERT INTO project_milestones"
        " (id, project_id, position, title, waiting_on) SELECT gen_random_uuid(), id, 0, 'x', 'x'"
        " FROM commercial_projects",
        "INSERT INTO project_result_links (id, project_id, criterion) SELECT gen_random_uuid(), id, 0"
        " FROM commercial_projects",
        "INSERT INTO project_handover_items (id, project_id, key) SELECT gen_random_uuid(), id, 'password'"
        " FROM commercial_projects",
    ):
        with pytest.raises(DBAPIError):
            db.execute(text(statement))
        db.rollback()

    def may(table: str, privilege: str, role: str = "acs_app_api") -> bool:
        return db.scalar(text("SELECT has_table_privilege(:r, :t, :p)"), {"r": role, "t": table, "p": privilege})

    for table in ("document_reviews", "project_result_links", "project_changes", "project_handover_items"):
        assert may(table, "SELECT") and may(table, "INSERT") and may(table, "UPDATE")
        assert not may(table, "SELECT", "acs_app_runtime")
    assert may("document_reviews", "DELETE") and may("project_result_links", "DELETE")
    assert not may("project_changes", "DELETE") and not may("project_handover_items", "DELETE")
