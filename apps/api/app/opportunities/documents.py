"""One version of a proposal or SOW as a printable document (docs/QUOTATIONS.md).

The client's document is built from the approved content only: no staff notes, no change note, no review findings, no
staff name. The team's document adds the notes and what is still missing, and says on every such part that it is not
for the client. Texts keep the language they were written in; the headings follow `locale`.

Nothing is cut in silence: long texts are split into paragraphs and long lists into tables that continue on the next
page with their header; a version that would not fit the limits of one document is refused by the renderer.
"""

from __future__ import annotations

import re
from collections.abc import Iterable
from datetime import date, datetime
from typing import Any, Literal

from app.crm.schedule import current
from app.models import Lead
from app.opportunities import drafts
from app.opportunities.models import LeadProposal, LeadProposalVersion, ProposalStatus
from app.opportunities.schemas import SECTIONS, ProposalContent
from app.reports.document import MAX_BLOCKS, Block, Bullets, Paragraph, ReportDocument, Section, Table, clean

BRAND = "A.I. Commerce Studio"
# The order a client reads in: what for, what exactly, on what conditions, how much.
ORDER = (
    "need",
    "facts",
    "scope",
    "deliverables",
    "exclusions",
    "assumptions",
    "dependencies",
    "responsibilities",
    "milestones",
    "acceptance_criteria",
    "risks",
    "support",
    "questions",
    "commercial",
)
assert set(ORDER) == set(SECTIONS)

# The same names as on the page of the quotation (apps/web/src/content/*/quotation.ts): a client may have both open.
TEXTS: dict[str, dict[str, Any]] = {
    "bg": {
        "kinds": {"proposal": "Оферта", "sow": "Описание на работата"},
        "client": "Клиент",
        "reference": "Референтен номер",
        "version": "Версия",
        "issued": "Дата",
        "valid_until": "Валидна до",
        "sections": {
            "need": "Вашата нужда",
            "facts": "Какво знаем досега",
            "scope": "Обхват",
            "deliverables": "Какво получавате",
            "exclusions": "Не е включено",
            "assumptions": "Допускания",
            "dependencies": "Зависимости",
            "responsibilities": "Отговорности",
            "milestones": "Етапи",
            "acceptance_criteria": "Как се приема работата",
            "risks": "Рискове",
            "support": "Поддръжка",
            "questions": "Въпроси за уточняване",
            "commercial": "Търговски условия",
        },
        "responsibilities": ("Дейност", "Отговаря"),
        "parties": {"client": "Клиентът", "provider": "Изпълнителят", "shared": "Общо"},
        "milestones": ("Етап", "Ориентировъчен срок"),
        "risks": ("Риск", "Как се ограничава"),
        "commercial": ("Условие", "Съдържание"),
        "commercial_fields": {
            "pricing_basis": "Основа на цената",
            "payment_terms": "Условия за плащане",
            "validity": "Валидност",
            "notes": "Бележки",
        },
        "timing_note": "Сроковете са ориентировъчни, докато не бъдат потвърдени писмено.",
        "states": {
            "draft": "Работен вариант: не е одобрен и не се изпраща на клиента.",
            "expired": "Срокът на валидност е изтекъл. За актуални условия се свържете с нас.",
            "accepted": "Отговор на клиента: прието.",
            "declined": "Отговор на клиента: отказано.",
        },
        "internal": "Вътрешен екземпляр",
        "internal_note": "Само за екипа. Не се изпраща на клиента.",
        "notes": "Вътрешни бележки",
        "no_notes": "Няма вътрешни бележки към тази версия.",
        "missing": "Непопълнени раздели",
        "empty": "Не е попълнено.",
        "footer": "Документът описва предложението и не е подписан договор.",
    },
    "en": {
        "kinds": {"proposal": "Quotation", "sow": "Statement of work"},
        "client": "Client",
        "reference": "Reference number",
        "version": "Version",
        "issued": "Date",
        "valid_until": "Valid until",
        "sections": {
            "need": "Your need",
            "facts": "What we know so far",
            "scope": "Scope",
            "deliverables": "What you get",
            "exclusions": "Not included",
            "assumptions": "Assumptions",
            "dependencies": "Dependencies",
            "responsibilities": "Responsibilities",
            "milestones": "Milestones",
            "acceptance_criteria": "How the work is accepted",
            "risks": "Risks",
            "support": "Support",
            "questions": "Questions to clarify",
            "commercial": "Commercial terms",
        },
        "responsibilities": ("Activity", "Responsible"),
        "parties": {"client": "The client", "provider": "The provider", "shared": "Shared"},
        "milestones": ("Milestone", "Indicative timing"),
        "risks": ("Risk", "How it is mitigated"),
        "commercial": ("Term", "Details"),
        "commercial_fields": {
            "pricing_basis": "Basis of the price",
            "payment_terms": "Payment terms",
            "validity": "Validity",
            "notes": "Notes",
        },
        "timing_note": "The timing is indicative until it is confirmed in writing.",
        "states": {
            "draft": "Working draft: not approved and not for sending to the client.",
            "expired": "The validity period has passed. Contact us for current terms.",
            "accepted": "The client's answer: accepted.",
            "declined": "The client's answer: declined.",
        },
        "internal": "Internal copy",
        "internal_note": "For the team only. Not for sending to the client.",
        "notes": "Internal notes",
        "no_notes": "There are no internal notes on this version.",
        "missing": "Sections still to be completed",
        "empty": "Not completed.",
        "footer": "This document describes the proposal and is not a signed contract.",
    },
}


def _whole(text: str) -> str:
    """Cleaned like every report text, and never shortened."""
    return clean(text, limit=len(text) + 1)


def _paragraphs(text: str, tone: Literal["normal", "muted"] = "normal") -> tuple[Paragraph, ...]:
    """The paragraphs of a text. More than fit in one section are joined, never dropped."""
    parts = [_whole(part) for part in re.split(r"\n+", text) if part.strip()]
    room = MAX_BLOCKS - 2
    if len(parts) > room:
        size = -(-len(parts) // room)
        parts = [" ".join(parts[start : start + size]) for start in range(0, len(parts), size)]
    return tuple(Paragraph(part, tone=tone) for part in parts)


def _bullets(items: Iterable[str]) -> tuple[Block, ...]:
    kept = tuple(_whole(item) for item in items if item.strip())
    return (Bullets(kept),) if kept else ()


def _table(headers: tuple[str, ...], rows: list[tuple[str, ...]]) -> tuple[Block, ...]:
    return (Table(headers, tuple(rows)),) if rows else ()


def _blocks(section: str, value: Any, t: dict[str, Any]) -> tuple[Block, ...]:
    if section in ("need", "scope"):
        return _paragraphs(value)
    if section == "responsibilities":
        return _table(t["responsibilities"], [(_whole(row["item"]), t["parties"][row["party"]]) for row in value])
    if section == "milestones":
        rows = [
            (
                _whole(": ".join(part for part in (row["title"], row["description"]) if part)),
                _whole(row["indicative_timing"]) or "-",
            )
            for row in value
        ]
        table = _table(t["milestones"], rows)
        return (*table, Paragraph(t["timing_note"], tone="muted")) if table else ()
    if section == "risks":
        return _table(t["risks"], [(_whole(row["risk"]), _whole(row["mitigation"]) or "-") for row in value])
    if section == "commercial":
        rows = [(t["commercial_fields"][name], _whole(text)) for name, text in value.items() if text.strip()]
        return _table(t["commercial"], rows)
    return _bullets(value)


def _day(value: date | datetime) -> str:
    day = current().local_day(value) if isinstance(value, datetime) else value
    return day.strftime("%d.%m.%Y")


def build(
    proposal: LeadProposal,
    version: LeadProposalVersion,
    lead: Lead,
    *,
    locale: str,
    audience: Literal["client", "internal"],
    reference: str | None = None,
    issued_on: datetime | None = None,
    valid_until: date | None = None,
    state: str | None = None,
) -> ReportDocument:
    """The document of one version. `state` is the state of its quotation, when it has one."""
    language: Literal["bg", "en"] = "en" if locale == "en" else "bg"
    t = TEXTS[language]
    content = ProposalContent.model_validate(version.content)
    data = content.sections()
    internal = audience == "internal"
    approved = proposal.status == ProposalStatus.APPROVED.value and proposal.approved_version == version.number

    notices: list[Block] = []
    if internal:
        notices.append(Paragraph(t["internal_note"], tone="notice"))
    if not approved:
        notices.append(Paragraph(t["states"]["draft"], tone="notice"))
    elif state in t["states"]:
        notices.append(Paragraph(t["states"][state], tone="notice"))

    sections: list[Section] = []
    for name in ORDER:
        blocks = _blocks(name, data[name], t)
        if not blocks and internal and name != "questions":
            blocks = (Paragraph(t["empty"], tone="muted"),)
        if blocks:
            sections.append(Section(t["sections"][name], blocks))
    if internal:
        missing = drafts.missing_sections(content)
        if missing:
            sections.append(Section(t["missing"], (Bullets(tuple(t["sections"][name] for name in missing)),)))
        notes = _paragraphs(version.internal_notes or "") or (Paragraph(t["no_notes"], tone="muted"),)
        sections.append(Section(t["notes"], notes))
    if notices:
        first = Section(t["internal"] if internal else t["kinds"][proposal.kind], tuple(notices))
        sections.insert(0, first)

    meta = [
        (t["client"], _whole(lead.company or lead.name)),
        (t["reference"], reference or proposal.id.hex[:8].upper()),
        (t["version"], str(version.number)),
        (t["issued"], _day(issued_on or proposal.approved_at or version.created_at)),
    ]
    if valid_until is not None:
        meta.append((t["valid_until"], _day(valid_until)))
    return ReportDocument(
        locale=language,
        brand=BRAND,
        title=_whole(proposal.title),
        subtitle=t["kinds"][proposal.kind],
        meta=tuple(meta),
        sections=tuple(sections),
        footer=t["footer"],
    )
