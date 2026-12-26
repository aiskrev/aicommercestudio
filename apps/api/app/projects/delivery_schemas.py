"""Request and response models of the delivery side of a project: overview, results, scope changes and handover.

Plain text with limits everywhere. An amount appears in one place only, the effect of a proposed scope change; the
accepted quotation and the project itself still hold no prices. Handover lines are checked more strictly than other
text, because that list is where a password would most easily end up.
"""

from __future__ import annotations

import re
import uuid
from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, Field, model_validator
from pydantic_core import PydanticCustomError

from app.ops.workflows import sanitize
from app.projects.delivery_models import HANDOVER_KEYS
from app.schemas import StrictModel

PriceKind = Literal["none", "increase", "decrease", "to_be_quoted"]
TimeKind = Literal["none", "longer", "shorter", "unknown"]
ChangeState = Literal["draft", "proposed", "agreed", "declined", "withdrawn"]
HandoverKey = Literal["code", "domain", "access", "instructions", "tests", "backups", "support_owner", "limitations"]
HandoverState = Literal["pending", "ready", "handed_over", "not_applicable"]
HandoverHolder = Literal["client", "studio", "shared", "third_party"]
ResultState = Literal[
    "none", "planned", "in_progress", "delivered", "waiting", "changes_requested", "accepted", "unavailable"
]

_WORD = r"(?:парол\w*|password|passcode|pin|пин|ключ\w*|api[ _-]?key|token|токен\w*|secret)"
#: "password: x", "the PIN is 4821" and a link that carries a login; shorter values than the general rule refuses.
_CREDENTIALS = (
    re.compile(_WORD + r"\s*[:=]\s*\S{3,}", re.IGNORECASE),
    re.compile(_WORD + r"\s+(?:е|is)\s+(?=\S*\d)\S{4,}", re.IGNORECASE),
    re.compile(r"\w+://[^\s/@:]+:[^\s/@]+@"),
)


def without_credentials(value: str) -> str:
    value = sanitize(value)
    if any(pattern.search(value) for pattern in _CREDENTIALS):
        raise PydanticCustomError("secrets", "Текстът прилича на парола, API ключ или токен. Моля, премахнете го.")
    return value


# --------------------------------------------------------------------------- overview


class ExpectedItem(BaseModel):
    """Something the project waits for from the customer."""

    kind: Literal["approve_scope", "review_result", "decide_document", "decide_change", "stage"]
    title: str | None = None
    version: int | None = None
    detail: str | None = None
    # Whether this member may do it now (approvals belong to the owner and the billing member).
    can_act: bool


class WorkItem(BaseModel):
    kind: Literal["prepare_scope", "prepare_start", "stage", "work", "answer_request", "maintenance"]
    title: str | None = None
    timing: str | None = None


class ConfirmedOut(BaseModel):
    kind: Literal["scope", "stage", "document", "change", "completion"]
    title: str | None = None
    version: int | None = None
    at: datetime
    by: Literal["client", "team"]


class NextResultOut(BaseModel):
    title: str
    indicative_timing: str | None
    in_progress: bool


class DependencyOut(BaseModel):
    who: Literal["offer", "client", "third_party"]
    text: str
    stage: str | None = None


class DocumentCounts(BaseModel):
    total: int
    waiting_decision: int
    changed_since_review: int


class OverviewOut(BaseModel):
    expected_from_you: list[ExpectedItem]
    we_are_doing: list[WorkItem]
    last_confirmed: ConfirmedOut | None
    next_result: NextResultOut | None
    dependencies: list[DependencyOut]
    # None while project documents are switched off: the page then shows neither a number nor a link.
    documents: DocumentCounts | None


# --------------------------------------------------------------------------- results per criterion


class ResultLinkOut(BaseModel):
    kind: Literal["document", "stage"]
    id: uuid.UUID
    # None for a document the customer can no longer open.
    title: str | None
    version: int | None = None
    state: ResultState
    at: datetime | None = None


class ResultOut(BaseModel):
    criterion: int
    text: str
    state: ResultState
    links: list[ResultLinkOut]


class ResultLinkIn(StrictModel):
    criterion: int = Field(ge=0, le=200)
    document_id: uuid.UUID | None = None
    milestone_id: uuid.UUID | None = None

    @model_validator(mode="after")
    def _one(self) -> ResultLinkIn:
        if (self.document_id is None) == (self.milestone_id is None):
            raise PydanticCustomError("result_link", "Choose either a document or a stage.")
        return self


class ResultsIn(StrictModel):
    expected_revision: int = Field(ge=1)
    links: Annotated[list[ResultLinkIn], Field(max_length=200)]


# --------------------------------------------------------------------------- scope changes


class ChangeIn(StrictModel):
    title: Annotated[str, Field(min_length=3, max_length=200), AfterValidator(sanitize)]
    reason: Annotated[str, Field(max_length=1000), AfterValidator(sanitize)] = ""
    scope_impact: Annotated[str, Field(min_length=3, max_length=2000), AfterValidator(sanitize)]
    price_kind: PriceKind
    # In euro, like the offers. Present exactly when the price goes up or down. Nothing is added for VAT, as for the
    # published prices (`tax_treatment` in price_schedule.json); the pages say so next to the amount.
    price_amount: Annotated[Decimal, Field(gt=0, le=Decimal("1000000"), decimal_places=2)] | None = None
    time_kind: TimeKind
    time_days: Annotated[int, Field(ge=1, le=730)] | None = None
    # The customer's request this change answers.
    request_id: uuid.UUID | None = None

    @model_validator(mode="after")
    def _effects(self) -> ChangeIn:
        if (self.price_kind in ("increase", "decrease")) != (self.price_amount is not None):
            raise PydanticCustomError(
                "change_price", "An amount is needed when the price goes up or down, and only then."
            )
        if (self.time_kind in ("longer", "shorter")) != (self.time_days is not None):
            raise PydanticCustomError(
                "change_time", "The number of days is needed when the time changes, and only then."
            )
        return self


class ChangeUpdate(ChangeIn):
    expected_revision: int = Field(ge=1)


class ChangeStep(StrictModel):
    expected_revision: int = Field(ge=1)


class ChangeDecision(StrictModel):
    # The revision of the change the customer read: a change that was withdrawn or replaced meanwhile is refused.
    expected_revision: int = Field(ge=1)
    decision: Literal["agree", "decline"]
    note: Annotated[str, Field(max_length=1000), AfterValidator(sanitize)] | None = None


class ChangeOut(BaseModel):
    id: uuid.UUID
    number: int
    title: str
    reason: str | None
    scope_impact: str
    price_kind: PriceKind
    price_amount: Decimal | None
    currency: Literal["EUR"] = "EUR"
    time_kind: TimeKind
    time_days: int | None
    state: ChangeState
    revision: int
    base_scope_version: int | None
    proposed_at: datetime | None
    decided_at: datetime | None
    decided_by: Literal["you", "member"] | None
    decision_note: str | None
    can_decide: bool


class StaffChangeOut(ChangeOut):
    request_id: uuid.UUID | None
    created_at: datetime


# --------------------------------------------------------------------------- handover


class HandoverItemIn(StrictModel):
    key: HandoverKey
    state: HandoverState
    holder: HandoverHolder
    note: Annotated[str, Field(max_length=300), AfterValidator(without_credentials)] = ""
    internal_note: Annotated[str, Field(max_length=500), AfterValidator(without_credentials)] = ""
    document_id: uuid.UUID | None = None


class HandoverIn(StrictModel):
    expected_revision: int = Field(ge=1)
    items: Annotated[list[HandoverItemIn], Field(min_length=len(HANDOVER_KEYS), max_length=len(HANDOVER_KEYS))]

    @model_validator(mode="after")
    def _every_line_once(self) -> HandoverIn:
        if {item.key for item in self.items} != set(HANDOVER_KEYS):
            raise PydanticCustomError("handover_lines", "Every line of the list must be present exactly once.")
        return self


class HandoverPublication(StrictModel):
    expected_revision: int = Field(ge=1)
    published: bool


class HandoverDocument(BaseModel):
    id: uuid.UUID
    title: str


class HandoverItemOut(BaseModel):
    key: HandoverKey
    state: HandoverState
    holder: HandoverHolder
    note: str | None
    document: HandoverDocument | None


class HandoverOut(BaseModel):
    published_at: datetime
    updated_at: datetime
    items: list[HandoverItemOut]


class StaffHandoverItemOut(HandoverItemOut):
    internal_note: str | None
    document_id: uuid.UUID | None


class StaffHandoverOut(BaseModel):
    published_at: datetime | None
    updated_at: datetime | None
    items: list[StaffHandoverItemOut]
    # Lines that stop the publication: still pending and without a word about what remains.
    blocking: list[HandoverKey]
