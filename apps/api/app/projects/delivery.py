"""Delivery of a project: overview, results per acceptance criterion, scope changes and the handover list.

Rules, enforced here and tested:

* Everything is read and written through a project the caller already resolved (the customer's own workspace, or staff's
  explicit project). A document, stage or request of another project is refused like a missing one.
* The customer's view is built from its own models (`delivery_schemas`), which have no field for an internal note, a
  staff name or a draft change. A document the customer cannot open shows no title.
* A scope change never edits the accepted quotation, the approved proposal version or `commercial_projects.scope`. It is
  fixed once proposed: another version of it is a new change. Only the owner or a `billing` member answers it, once.
* The handover list holds states and short notes. Text that looks like a credential is refused before it is stored.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.accounts.models import CustomerAccount, OutboxKind
from app.config import get_settings
from app.models import AdminUser, utcnow
from app.projects import notify, overview
from app.projects.delivery_models import (
    HANDOVER_KEYS,
    DocumentReview,
    ProjectChange,
    ProjectHandoverItem,
    ProjectResultLink,
)
from app.projects.delivery_schemas import (
    ChangeDecision,
    ChangeIn,
    ChangeOut,
    ConfirmedOut,
    DocumentCounts,
    HandoverDocument,
    HandoverIn,
    HandoverItemOut,
    HandoverOut,
    OverviewOut,
    ResultLinkOut,
    ResultOut,
    ResultsIn,
    ResultState,
    StaffChangeOut,
    StaffHandoverItemOut,
    StaffHandoverOut,
)
from app.projects.doc_models import DocumentApproval, ProjectDocument, ProjectDocumentVersion
from app.projects.models import CommercialProject, ProjectEvent, ProjectMilestone, ProjectStatus
from app.projects.review import up_to_date
from app.projects.service import APPROVER_ROLES, ProjectError, _audit, _event, _milestones, _scope, _stale, _touch

S = ProjectStatus
#: A scope that was not approved yet is changed in the offer; a finished project starts new work with a new offer.
#: Proposing and answering follow the same rule: what was not answered before the completion waits for the maintenance.
CHANGE_STATUSES = (S.APPROVED.value, S.IN_PROGRESS.value, S.CLIENT_REVIEW.value, S.MAINTENANCE.value)
#: The list is final only when there is something to hand over.
HANDOVER_STATUSES = (S.CLIENT_REVIEW.value, S.COMPLETED.value, S.MAINTENANCE.value)


def documents_on() -> bool:
    return get_settings().project_documents_enabled


def changes_on() -> bool:
    settings = get_settings()
    return settings.project_changes_enabled and settings.commercial_projects_enabled


# --------------------------------------------------------------------------- what the customer can open


@dataclass(frozen=True)
class OpenDocument:
    document: ProjectDocument
    version: ProjectDocumentVersion
    #: Decisions and requests about any published version, oldest first.
    approvals: list[tuple[int, DocumentApproval]]

    def state(self) -> ResultState:
        """Where the current version stands. A decision on an older version says nothing about the current one."""
        latest = [row for number, row in self.approvals if number == self.version.number]
        if any(row.state == "pending" for row in latest):
            return "waiting"
        decided = [row for row in latest if row.state in ("approved", "rejected")]
        if not decided:
            return "delivered"
        return "accepted" if decided[-1].state == "approved" else "changes_requested"


def _open_documents(db: Session, project: CommercialProject) -> dict[uuid.UUID, OpenDocument]:
    """The documents the customer sees now: not archived, with a published version. Empty while the module is off."""
    if not documents_on():
        return {}
    documents = {
        row.id: row
        for row in db.scalars(
            select(ProjectDocument)
            .where(ProjectDocument.project_id == project.id, ProjectDocument.archived_at.is_(None))
            .order_by(ProjectDocument.created_at, ProjectDocument.id)
        ).all()
    }
    published = db.scalars(
        select(ProjectDocumentVersion)
        .where(ProjectDocumentVersion.document_id.in_(documents), ProjectDocumentVersion.state == "published")
        .order_by(ProjectDocumentVersion.number)
    ).all()
    numbers = {version.id: version.number for version in published}
    latest = {version.document_id: version for version in published}
    approvals: dict[uuid.UUID, list[tuple[int, DocumentApproval]]] = {}
    for row in db.scalars(
        select(DocumentApproval)
        .where(DocumentApproval.project_id == project.id)
        .order_by(DocumentApproval.created_at, DocumentApproval.id)
    ).all():
        if row.version_id in numbers:
            approvals.setdefault(row.document_id, []).append((numbers[row.version_id], row))
    return {
        key: OpenDocument(document, latest[key], approvals.get(key, []))
        for key, document in documents.items()
        if key in latest
    }


# --------------------------------------------------------------------------- overview


def _confirmed(
    db: Session, project: CommercialProject, documents: dict[uuid.UUID, OpenDocument], changes: list[ProjectChange]
) -> list[ConfirmedOut]:
    out: list[ConfirmedOut] = []
    if project.approved_at is not None:
        out.append(ConfirmedOut(kind="scope", version=project.scope_version, at=project.approved_at, by="client"))
    for item in documents.values():
        out += [
            ConfirmedOut(kind="document", title=item.document.title, version=number, at=row.decided_at, by="client")
            for number, row in item.approvals
            if row.state == "approved" and row.decided_at is not None
        ]
    out += [
        ConfirmedOut(kind="change", title=change.title, version=change.number, at=change.decided_at, by="client")
        for change in changes
        if change.state == "agreed" and change.decided_at is not None
    ]
    completion = db.scalar(
        select(ProjectEvent)
        .where(
            ProjectEvent.project_id == project.id,
            ProjectEvent.kind == "status",
            ProjectEvent.meta["to"].astext == S.COMPLETED.value,
        )
        .order_by(ProjectEvent.created_at.desc())
        .limit(1)
    )
    if completion is not None:
        out.append(
            ConfirmedOut(
                kind="completion",
                at=completion.created_at,
                by="client" if completion.author_kind == "client" else "team",
            )
        )
    return out


def overview_out(
    db: Session,
    project: CommercialProject,
    role: str,
    viewer: uuid.UUID | None,
    documents: dict[uuid.UUID, OpenDocument],
    stages: list[ProjectMilestone],
) -> OverviewOut:
    changes = _changes(db, project) if changes_on() else []
    pending = [
        overview.Pending(
            "decide_document",
            item.document.title,
            version=item.version.number,
            detail=next((row.message for _, row in reversed(item.approvals) if row.state == "pending"), None),
        )
        for item in documents.values()
        if item.state() == "waiting"
    ]
    pending += [
        overview.Pending("decide_change", change.title, version=change.number)
        for change in changes
        if change.state == "proposed" and project.status in CHANGE_STATUSES
    ]
    counts = None
    if documents_on():
        reviewed = dict(
            db.execute(
                select(DocumentReview.document_id, DocumentReview.version).where(
                    DocumentReview.account_id == viewer, DocumentReview.document_id.in_(documents)
                )
            ).all()
            if viewer is not None
            else []
        )
        counts = DocumentCounts(
            total=len(documents),
            waiting_decision=sum(1 for item in documents.values() if item.state() == "waiting"),
            changed_since_review=sum(
                1
                for key, item in documents.items()
                if key in reviewed
                and not up_to_date(
                    item.version.number, reviewed[key], own=item.version.uploaded_by_account_id == viewer
                )
            ),
        )
    scope = _scope(project)
    requests = db.scalars(
        select(ProjectEvent.kind)
        .where(ProjectEvent.project_id == project.id, ProjectEvent.state == "open")
        .order_by(ProjectEvent.created_at)
    ).all()
    return overview.build(
        status=project.status,
        role=role,
        stages=stages,
        offer_dependencies=scope.dependencies if scope else [],
        pending=pending,
        open_requests=requests,
        confirmed=_confirmed(db, project, documents, changes),
        documents=counts,
    )


# --------------------------------------------------------------------------- results per criterion


def results_out(
    db: Session,
    project: CommercialProject,
    documents: dict[uuid.UUID, OpenDocument],
    stages: list[ProjectMilestone],
    *,
    staff: bool,
) -> list[ResultOut]:
    scope = _scope(project)
    if scope is None or not scope.acceptance_criteria:
        return []
    by_stage = {stage.id: stage for stage in stages}
    links: dict[int, list[ResultLinkOut]] = {}
    rows = db.scalars(
        select(ProjectResultLink)
        .where(ProjectResultLink.project_id == project.id)
        .order_by(ProjectResultLink.criterion, ProjectResultLink.created_at, ProjectResultLink.id)
    ).all()
    hidden = [row.document_id for row in rows if row.document_id and row.document_id not in documents]
    titles = (
        dict(db.execute(select(ProjectDocument.id, ProjectDocument.title).where(ProjectDocument.id.in_(hidden))).all())
        if staff and hidden
        else {}
    )
    for row in rows:
        if row.milestone_id is not None:
            stage = by_stage[row.milestone_id]
            link = ResultLinkOut(
                kind="stage",
                id=stage.id,
                title=stage.title,
                state="delivered" if stage.status == "done" else stage.status,  # type: ignore[arg-type]
                at=stage.completed_at,
            )
        elif row.document_id in documents:
            item = documents[row.document_id]
            link = ResultLinkOut(
                kind="document",
                id=item.document.id,
                title=item.document.title,
                version=item.version.number,
                state=item.state(),
                at=item.version.published_at,
            )
        elif not documents_on() and not staff:
            continue  # the module is off: the customer page has nowhere to send them
        else:
            link = ResultLinkOut(
                kind="document", id=row.document_id, title=titles.get(row.document_id), state="unavailable"
            )
        links.setdefault(row.criterion, []).append(link)
    return [
        ResultOut(
            criterion=index,
            text=text,
            state=overview.result_state(link.state for link in links.get(index, [])),
            links=links.get(index, []),
        )
        for index, text in enumerate(scope.acceptance_criteria)
    ]


def set_results(
    db: Session, project: CommercialProject, payload: ResultsIn, actor: AdminUser, ip_hash: str | None
) -> None:
    """Replaces the links between criteria and results. The caller holds the project's row lock."""
    if payload.expected_revision != project.revision:
        raise _stale()
    scope = _scope(project)
    criteria = len(scope.acceptance_criteria) if scope else 0
    wanted: dict[tuple[int, uuid.UUID | None, uuid.UUID | None], None] = {}
    for link in payload.links:
        if link.criterion >= criteria:
            raise ProjectError(422, "criterion_unknown", "The accepted scope has no such acceptance criterion.")
        wanted[(link.criterion, link.document_id, link.milestone_id)] = None
    known_documents = set(
        db.scalars(
            select(ProjectDocument.id).where(
                ProjectDocument.project_id == project.id, ProjectDocument.archived_at.is_(None)
            )
        ).all()
    )
    known_stages = {stage.id for stage in _milestones(db, project)}
    for _, document_id, milestone_id in wanted:
        if document_id is not None and document_id not in known_documents:
            raise ProjectError(422, "document_unknown", "A document does not belong to this project or is archived.")
        if milestone_id is not None and milestone_id not in known_stages:
            raise ProjectError(422, "milestone_unknown", "A stage does not belong to this project.")
    db.execute(delete(ProjectResultLink).where(ProjectResultLink.project_id == project.id))
    for criterion, document_id, milestone_id in wanted:
        db.add(
            ProjectResultLink(
                project_id=project.id,
                criterion=criterion,
                document_id=document_id,
                milestone_id=milestone_id,
                created_by_admin_id=actor.id,
            )
        )
    _touch(project)
    _audit(db, "project.results", project, actor=actor, ip_hash=ip_hash, count=len(wanted))
    db.commit()


# --------------------------------------------------------------------------- scope changes


def _changes(db: Session, project: CommercialProject) -> list[ProjectChange]:
    return list(
        db.scalars(
            select(ProjectChange).where(ProjectChange.project_id == project.id).order_by(ProjectChange.number)
        ).all()
    )


def _change_values(change: ProjectChange, viewer: uuid.UUID | None, *, can_decide: bool) -> dict[str, object]:
    decided_by = None
    if change.decided_at is not None:
        decided_by = "you" if viewer is not None and change.decided_by_account_id == viewer else "member"
    fields = (
        "id",
        "number",
        "title",
        "reason",
        "scope_impact",
        "price_kind",
        "price_amount",
        "time_kind",
        "time_days",
        "state",
        "revision",
        "base_scope_version",
        "proposed_at",
        "decided_at",
        "decision_note",
    )
    return {
        **{name: getattr(change, name) for name in fields},
        "decided_by": decided_by,
        "can_decide": can_decide and change.state == "proposed",
    }


def client_changes(db: Session, project: CommercialProject, account_id: uuid.UUID, role: str) -> list[ChangeOut] | None:
    """What was put to the customer. A draft was not; None while the module is off."""
    if not changes_on():
        return None
    can_decide = role in APPROVER_ROLES and project.status in CHANGE_STATUSES
    return [
        ChangeOut(**_change_values(change, account_id, can_decide=can_decide))
        for change in _changes(db, project)
        if change.proposed_at is not None
    ]


def staff_changes(db: Session, project: CommercialProject) -> list[StaffChangeOut] | None:
    if not changes_on():
        return None
    return [
        StaffChangeOut(
            **_change_values(change, None, can_decide=False),
            request_id=change.request_event_id,
            created_at=change.created_at,
        )
        for change in _changes(db, project)
    ]


def change_of(db: Session, project: CommercialProject, change_id: uuid.UUID, *, client: bool = False) -> ProjectChange:
    """The change of this project, locked. A draft answers the customer like a missing one."""
    query = (
        select(ProjectChange)
        .where(ProjectChange.id == change_id, ProjectChange.project_id == project.id)
        .with_for_update()
    )
    if client:
        query = query.where(ProjectChange.proposed_at.is_not(None))
    change = db.scalar(query)
    if change is None:
        raise ProjectError(404, "change_not_found", "Not found.")
    return change


def _change_stale() -> ProjectError:
    return ProjectError(409, "change_stale", "The change was edited by someone else. Reload and try again.")


def _allowed_now(project: CommercialProject) -> None:
    if project.status not in CHANGE_STATUSES:
        raise ProjectError(
            409, "change_not_allowed", "A scope change needs an approved scope and a project that is not finished."
        )


def _require_request(db: Session, project: CommercialProject, request_id: uuid.UUID | None) -> None:
    if request_id is None:
        return
    found = db.scalar(
        select(ProjectEvent.id).where(
            ProjectEvent.id == request_id,
            ProjectEvent.project_id == project.id,
            ProjectEvent.kind == "change_request",
        )
    )
    if found is None:
        raise ProjectError(404, "request_not_found", "Request not found.")


def _fill(change: ProjectChange, payload: ChangeIn) -> None:
    change.title = payload.title
    change.reason = payload.reason or None
    change.scope_impact = payload.scope_impact
    change.price_kind = payload.price_kind
    change.price_amount = payload.price_amount
    change.time_kind = payload.time_kind
    change.time_days = payload.time_days
    change.request_event_id = payload.request_id


def _open_title(db: Session, project: CommercialProject, title: str) -> ProjectChange | None:
    return db.scalar(
        select(ProjectChange).where(
            ProjectChange.project_id == project.id,
            ProjectChange.title == title,
            ProjectChange.state.in_(("draft", "proposed")),
        )
    )


def create_change(
    db: Session, project: CommercialProject, payload: ChangeIn, actor: AdminUser, ip_hash: str | None
) -> tuple[ProjectChange, bool]:
    """A draft only staff see. The same title again returns the open change. The caller holds the project's lock."""
    _allowed_now(project)
    _require_request(db, project, payload.request_id)
    existing = _open_title(db, project, payload.title)
    if existing is not None:
        return existing, False
    last = db.scalar(select(func.max(ProjectChange.number)).where(ProjectChange.project_id == project.id))
    change = ProjectChange(
        project_id=project.id,
        number=(last or 0) + 1,
        base_scope_version=project.scope_version,
        created_by_admin_id=actor.id,
    )
    _fill(change, payload)
    db.add(change)
    db.flush()
    _audit(db, "project.change_created", project, actor=actor, ip_hash=ip_hash, change=str(change.id))
    db.commit()
    return change, True


def update_change(
    db: Session,
    project: CommercialProject,
    change: ProjectChange,
    payload: ChangeIn,
    expected_revision: int,
    actor: AdminUser,
    ip_hash: str | None,
) -> None:
    if change.state != "draft":
        raise ProjectError(409, "change_locked", "The customer has seen this change. Withdraw it and write a new one.")
    if change.revision != expected_revision:
        raise _change_stale()
    _require_request(db, project, payload.request_id)
    other = _open_title(db, project, payload.title)
    if other is not None and other.id != change.id:
        raise ProjectError(409, "change_title_exists", "Another open change has the same title.")
    _fill(change, payload)
    change.revision += 1
    _audit(db, "project.change_updated", project, actor=actor, ip_hash=ip_hash, change=str(change.id))
    db.commit()


def propose_change(
    db: Session,
    project: CommercialProject,
    change: ProjectChange,
    expected_revision: int,
    actor: AdminUser,
    ip_hash: str | None,
) -> bool:
    if change.state == "proposed":
        return False
    if change.state != "draft":
        raise ProjectError(409, "change_closed", "This change is closed.")
    if change.revision != expected_revision:
        raise _change_stale()
    _allowed_now(project)
    change.state = "proposed"
    change.proposed_at = utcnow()
    change.revision += 1
    request = db.get(ProjectEvent, change.request_event_id) if change.request_event_id else None
    if request is not None and request.state == "open":
        request.state = "answered"
    _touch(project)
    event = _event(
        db,
        project,
        "approval",
        author_kind="staff",
        admin=actor,
        meta={"action": "change_proposed", "change": change.number, "title": change.title},
    )
    notify.queue(db, project, OutboxKind.APPROVAL_REQUESTED, event.id)
    _audit(db, "project.change_proposed", project, actor=actor, ip_hash=ip_hash, change=str(change.id))
    db.commit()
    return True


def withdraw_change(
    db: Session,
    project: CommercialProject,
    change: ProjectChange,
    expected_revision: int,
    actor: AdminUser,
    ip_hash: str | None,
) -> bool:
    if change.state == "withdrawn":
        return False
    if change.state not in ("draft", "proposed"):
        raise ProjectError(409, "change_closed", "The customer already answered this change.")
    if change.revision != expected_revision:
        raise _change_stale()
    seen = change.state == "proposed"
    change.state = "withdrawn"
    change.revision += 1
    if seen:
        _touch(project)
        _event(
            db,
            project,
            "approval",
            author_kind="staff",
            admin=actor,
            meta={"action": "change_withdrawn", "change": change.number, "title": change.title},
        )
    _audit(db, "project.change_withdrawn", project, actor=actor, ip_hash=ip_hash, change=str(change.id))
    db.commit()
    return True


def decide_change(
    db: Session,
    project: CommercialProject,
    change: ProjectChange,
    payload: ChangeDecision,
    account: CustomerAccount,
    role: str,
    ip_hash: str | None,
) -> bool:
    """The customer's answer to a proposed change. It is recorded beside the accepted offer, which stays as it is."""
    if role not in APPROVER_ROLES:
        raise ProjectError(403, "role_not_allowed", "Your role in this workspace may not take this decision.")
    wanted = "agreed" if payload.decision == "agree" else "declined"
    if change.state == wanted:
        return False  # the same answer again changes nothing
    if change.state != "proposed":
        raise ProjectError(409, "change_closed", "This change was already answered or withdrawn.")
    _allowed_now(project)
    if change.revision != payload.expected_revision:
        raise _change_stale()
    note = (payload.note or "").strip()
    if wanted == "declined" and len(note) < 3:
        raise ProjectError(422, "note_required", "Say why the change does not suit you.")
    change.state = wanted
    change.decided_by_account_id = account.id
    change.decided_at = utcnow()
    change.decision_note = note or None
    change.revision += 1
    _touch(project)
    _event(
        db,
        project,
        "approval",
        author_kind="client",
        account=account.id,
        body=note or None,
        meta={"action": f"change_{wanted}", "change": change.number, "title": change.title},
    )
    _audit(
        db,
        "project.change_decided",
        project,
        label=f"account:{account.id}",
        ip_hash=ip_hash,
        change=str(change.id),
        decision=wanted,
    )
    db.commit()
    return True


# --------------------------------------------------------------------------- handover


def _handover_rows(db: Session, project: CommercialProject) -> dict[str, ProjectHandoverItem]:
    return {
        row.key: row
        for row in db.scalars(select(ProjectHandoverItem).where(ProjectHandoverItem.project_id == project.id)).all()
    }


def _blocking(rows: dict[str, ProjectHandoverItem]) -> list[str]:
    return [key for key in HANDOVER_KEYS if key not in rows or (rows[key].state == "pending" and not rows[key].note)]


def client_handover(
    db: Session, project: CommercialProject, documents: dict[uuid.UUID, OpenDocument]
) -> HandoverOut | None:
    if project.handover_published_at is None:
        return None
    rows = _handover_rows(db, project)
    items = []
    for key in HANDOVER_KEYS:
        row = rows.get(key)
        if row is None:
            continue
        item = documents.get(row.document_id) if row.document_id else None
        items.append(
            HandoverItemOut(
                key=key,
                state=row.state,
                holder=row.holder,
                note=row.note,
                document=HandoverDocument(id=item.document.id, title=item.document.title) if item else None,
            )
        )
    return HandoverOut(
        published_at=project.handover_published_at,
        updated_at=max([row.updated_at for row in rows.values()], default=project.handover_published_at),
        items=items,
    )


def staff_handover(db: Session, project: CommercialProject) -> StaffHandoverOut:
    rows = _handover_rows(db, project)
    linked = [row.document_id for row in rows.values() if row.document_id]
    titles = (
        dict(db.execute(select(ProjectDocument.id, ProjectDocument.title).where(ProjectDocument.id.in_(linked))).all())
        if linked
        else {}
    )
    items = []
    for key in HANDOVER_KEYS:
        row = rows.get(key)
        title = titles.get(row.document_id) if row and row.document_id else None
        items.append(
            StaffHandoverItemOut(
                key=key,
                state=row.state if row else "pending",
                holder=row.holder if row else "studio",
                note=row.note if row else None,
                internal_note=row.internal_note if row else None,
                document_id=row.document_id if row else None,
                document=HandoverDocument(id=row.document_id, title=title) if row and title else None,
            )
        )
    return StaffHandoverOut(
        published_at=project.handover_published_at,
        updated_at=max([row.updated_at for row in rows.values()], default=None),
        items=items,
        blocking=_blocking(rows),  # type: ignore[arg-type]
    )


def _require_complete(rows: dict[str, ProjectHandoverItem]) -> None:
    if _blocking(rows):
        raise ProjectError(
            422, "handover_incomplete", "Every line that is still pending needs a note about what remains."
        )


def set_handover(
    db: Session, project: CommercialProject, payload: HandoverIn, actor: AdminUser, ip_hash: str | None
) -> None:
    """Replaces the list. A published list stays published, so it must stay complete."""
    if payload.expected_revision != project.revision:
        raise _stale()
    wanted = {item.document_id for item in payload.items if item.document_id}
    known = set(
        db.scalars(
            select(ProjectDocument.id).where(
                ProjectDocument.project_id == project.id,
                ProjectDocument.archived_at.is_(None),
                ProjectDocument.id.in_(wanted),
            )
        ).all()
    )
    if wanted - known:
        raise ProjectError(422, "document_unknown", "A document does not belong to this project or is archived.")
    rows = _handover_rows(db, project)
    now = utcnow()
    for item in payload.items:
        row = rows.get(item.key)
        if row is None:
            row = rows[item.key] = ProjectHandoverItem(project_id=project.id, key=item.key)
            db.add(row)
        before = (row.state, row.holder, row.note, row.internal_note, row.document_id)
        after = (item.state, item.holder, item.note or None, item.internal_note or None, item.document_id)
        if before != after:
            row.state, row.holder, row.note, row.internal_note, row.document_id = after
            row.updated_by_admin_id, row.updated_at = actor.id, now
    if project.handover_published_at is not None:
        _require_complete(rows)
    _touch(project)
    _audit(db, "project.handover_saved", project, actor=actor, ip_hash=ip_hash)
    db.commit()


def publish_handover(
    db: Session,
    project: CommercialProject,
    published: bool,
    expected_revision: int,
    actor: AdminUser,
    ip_hash: str | None,
) -> bool:
    if published == (project.handover_published_at is not None):
        return False
    if expected_revision != project.revision:
        raise _stale()
    if published:
        if project.status not in HANDOVER_STATUSES:
            raise ProjectError(409, "handover_too_early", "The list is shown once the result is delivered for review.")
        _require_complete(_handover_rows(db, project))
    project.handover_published_at = utcnow() if published else None
    _touch(project)
    if published:
        event = _event(db, project, "delivery", author_kind="staff", admin=actor, meta={"action": "handover_published"})
        notify.queue(db, project, OutboxKind.PROJECT_UPDATE, event.id)
    _audit(db, "project.handover_published", project, actor=actor, ip_hash=ip_hash, published=published)
    db.commit()
    return True


# --------------------------------------------------------------------------- both views


def client_view(db: Session, project: CommercialProject, account_id: uuid.UUID, role: str) -> dict[str, object]:
    documents = _open_documents(db, project)
    stages = _milestones(db, project)
    return {
        "overview": overview_out(db, project, role, account_id, documents, stages),
        "results": results_out(db, project, documents, stages, staff=False),
        "changes": client_changes(db, project, account_id, role),
        "handover": client_handover(db, project, documents),
    }


def staff_view(db: Session, project: CommercialProject) -> dict[str, object]:
    """The same overview the customer's owner sees, and the working state of the rest."""
    documents = _open_documents(db, project)
    stages = _milestones(db, project)
    return {
        "overview": overview_out(db, project, "owner", None, documents, stages),
        "results": results_out(db, project, documents, stages, staff=True),
        "changes": staff_changes(db, project),
        "handover": staff_handover(db, project),
    }
