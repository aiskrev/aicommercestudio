"""First drafts of proposals and SOWs, and the review checks run on every version.

The draft assembler is deterministic: it copies what staff recorded on the opportunity (problem,
scope, constraints, recommendation) into the sections and fills everything else with explicit
placeholders. It never invents a price, a staffing level, a date, a guarantee or a signature, and
the commercial section is always the placeholder: only a person writes commercial terms. The output
is stored with origin `generated_draft` and can only be approved after a person has completed it.

`review()` flags wording that a proposal must not contain unless a person deliberately wrote it
(guarantees, signatures, prices outside the commercial section, staffing numbers) and blocks
approval while the commercial section is incomplete.
"""

from __future__ import annotations

import re
from collections import Counter
from typing import Any

from app.brief.spec import fact_text, label, spec
from app.crm import questions
from app.models import Lead
from app.opportunities import configured
from app.opportunities.models import LeadOpportunity, ProposalKind
from app.opportunities.schemas import (
    ADDED_SECTIONS,
    SECTIONS,
    Commercial,
    DiffChange,
    DiffItem,
    Finding,
    ProposalContent,
)
from app.workshops import workshop_title

PLACEHOLDER = {"bg": "[ПОПЪЛВА СЕ ОТ ЧОВЕК]", "en": "[TO BE COMPLETED BY A PERSON]"}
# Any bracketed template hint ("[TO BE COMPLETED BY A PERSON]", "[List the deliverables …]").
_PLACEHOLDER_RE = re.compile(r"\[[^\]\n]{3,}\]")

_GUARANTEE_RE = re.compile(r"\bguarante\w*|\bгаранти\w*", re.IGNORECASE)
_SIGNATURE_RE = re.compile(r"\bsigned\b|\bsignature\w*|\bподпис\w*", re.IGNORECASE)
_PRICE_RE = re.compile(
    r"(?:[€$£]\s?\d)|(?:\d[\d\s.,]*\s?(?:€|eur\b|euro\w*|bgn\b|лв\.?|лева|usd\b|\$|£))", re.IGNORECASE
)
_STAFFING_RE = re.compile(
    r"\b\d+\s*(?:fte\b|engineers?\b|developers?\b|consultants?\b|инженер\w*|разработчи\w*|консултант\w*)",
    re.IGNORECASE,
)

_TEXT = {
    "bg": {
        "scope_missing": "[Опишете обхвата: какво е включено, за кои системи и екипи.]",
        "problem": "Проблем, описан от клиента: {value}",
        "constraints": "Технически ограничения: {value}",
        "workshop": "Първа стъпка: „{value}“ от каталога с работни срещи и оценки.",
        "assessment": "Подготовка: безплатната оценка „{value}“.",
        "deliverables": ["[Избройте конкретните резултати, които клиентът получава.]"],
        "assumptions": [
            "Клиентът осигурява достъп до хората, системите и документите в обхвата навреме.",
            "Изводите се основават на предоставената информация; не обещаваме конкретни резултати.",
        ],
        "exclusions": [
            "Всичко, което не е изрично описано в обхвата.",
            "Внедряване и промени в продукционни системи, освен ако не са изрично договорени.",
        ],
        "dependencies": ["[Избройте зависимостите от клиента и от трети страни.]"],
        "responsibilities": [
            ("client", "Определя отговорник и участници от своя страна."),
            ("provider", "Подготвя и провежда договорените дейности и предава резултатите."),
            ("shared", "Съгласуват обхвата, графика и приемането на резултатите."),
        ],
        "acceptance": ["[Опишете как клиентът приема всеки резултат.]"],
        "milestones": [("[Етап]", "[Описание]", "[Ориентировъчен срок — уточнява се]")],
        "risks": [("[Риск]", "[Как се ограничава]")],
        "need_missing": "[Опишете нуждата с думите на клиента от запитването.]",
        "goal": "Цел, посочена от клиента: {value}.",
        "facts_missing": "[Избройте фактите, които клиентът е потвърдил.]",
        "platform": "Платформа: {value}.",
        "website": "Сегашен сайт: {value}.",
        "timeline": "Желан срок според клиента: {value}. Не е потвърден график.",
        "constraint": "Условие от клиента: {value}.",
        "support": "Заявено от клиента за след предаването: {value}. [Опишете какво включва и при какви условия.]",
        "support_missing": "[Опишете поддръжката след предаването или отбележете, че не е включена.]",
        "internal": "Само за екипа. Числата са от инструменти на сайта: не са обещание и не са част от офертата.",
        "budget": "Бюджет, посочен от клиента: {value}.",
        "tool_value": "{tool}, {origin}: {label} = {value} (версия {version}).",
        "origins": {
            "calculated": "изчислено",
            "estimate": "ориентировъчно",
            "catalogue": "от каталога",
            "demo": "демонстрация",
            "entered": "въведено от клиента",
        },
        "unpriced": "Без публикувана цена: {value}.",
        "more": "Още {count} стойности има в запитването.",
    },
    "en": {
        "scope_missing": "[Describe the scope: what is included, for which systems and teams.]",
        "problem": "Problem as described by the client: {value}",
        "constraints": "Technical constraints: {value}",
        "workshop": 'First step: "{value}" from the workshops and assessments catalogue.',
        "assessment": 'Preparation: the free "{value}" assessment.',
        "deliverables": ["[List the concrete deliverables the client receives.]"],
        "assumptions": [
            "The client provides access to the people, systems and documents in scope in time.",
            "The findings rest on the information provided; no specific outcome is promised.",
        ],
        "exclusions": [
            "Anything not explicitly described in the scope.",
            "Implementation and changes to production systems unless explicitly agreed.",
        ],
        "dependencies": ["[List the dependencies on the client and on third parties.]"],
        "responsibilities": [
            ("client", "Names an owner and the participants on its side."),
            ("provider", "Prepares and runs the agreed activities and hands over the deliverables."),
            ("shared", "Agree the scope, the schedule and the acceptance of the deliverables."),
        ],
        "acceptance": ["[Describe how the client accepts each deliverable.]"],
        "milestones": [("[Milestone]", "[Description]", "[Indicative timing — to be agreed]")],
        "risks": [("[Risk]", "[How it is mitigated]")],
        "need_missing": "[Describe the need in the client's own words from the enquiry.]",
        "goal": "Goal stated by the client: {value}.",
        "facts_missing": "[List the facts the client has confirmed.]",
        "platform": "Platform: {value}.",
        "website": "Current website: {value}.",
        "timeline": "Timing the client would like: {value}. It is not an agreed schedule.",
        "constraint": "Condition from the client: {value}.",
        "support": "Requested by the client for after the handover: {value}. [Describe what it covers and the terms.]",
        "support_missing": "[Describe the support after the handover, or say that it is not included.]",
        "internal": "Staff only. The figures come from tools on the site: not a promise and not part of the offer.",
        "budget": "Budget stated by the client: {value}.",
        "tool_value": "{tool}, {origin}: {label} = {value} (version {version}).",
        "origins": {
            "calculated": "calculated",
            "estimate": "indicative",
            "catalogue": "from the catalogue",
            "demo": "demonstration",
            "entered": "entered by the client",
        },
        "unpriced": "No published price: {value}.",
        "more": "{count} more values are in the enquiry.",
    },
}

# The words of the enquiry form for the values stored with a quote request.
_FORM = {
    "platform": {
        "shopify": ("Shopify", "Shopify"),
        "woocommerce": ("WooCommerce", "WooCommerce"),
        "custom": ("собствена разработка", "custom build"),
        "other": ("друга", "another one"),
    },
    "timeline": {
        "asap": ("възможно най-скоро", "as soon as possible"),
        "within_1_month": ("до 1 месец", "within 1 month"),
        "within_3_months": ("до 3 месеца", "within 3 months"),
        "flexible": ("гъвкав", "flexible"),
    },
    "budget": {
        "under_2500": ("под 2 500 €", "under €2,500"),
        "2500_10000": ("2 500 – 10 000 €", "€2,500 – €10,000"),
        "10000_25000": ("10 000 – 25 000 €", "€10,000 – €25,000"),
        "over_25000": ("над 25 000 €", "over €25,000"),
    },
}
NOTES_LIMIT = 4000
# The longest text of one section (LongText in schemas.py).
SECTION_LIMIT = 4000
# What a visitor set in a calculator to try a scenario (shares, the period) is not a fact about the business.
SCENARIO_UNITS = ("percent", "months")


def _form(kind: str, value: str | None, locale: str) -> str | None:
    words = _FORM[kind].get(value or "")
    return words[1 if locale == "en" else 0] if words else None


def _shorten(text: str, limit: int) -> str:
    """Cut at a word, with an ellipsis; one very long word is cut where the limit is."""
    if len(text) <= limit:
        return text
    cut = text[: limit - 1]
    space = max(cut.rfind(" "), cut.rfind("\n"))
    if not text[limit - 1].isspace() and space > limit - 100:
        cut = cut[:space]
    return cut.rstrip(" \n,;:") + "…"


def _paragraphs(parts: list[str], limit: int = SECTION_LIMIT) -> str:
    """The parts of one section. When they do not fit together the longest give way: the record keeps the whole text."""
    out = list(parts)
    room = limit - 2 * (len(parts) - 1)
    shortest_first = sorted(range(len(parts)), key=lambda index: len(parts[index]))
    for done, index in enumerate(shortest_first):
        out[index] = _shorten(parts[index], room // (len(parts) - done))
        room -= len(out[index])
    return "\n\n".join(out)


def _brief_facts(lead: Lead, locale: str):
    """(tool title, version, fact label, origin, staff only, words) for every stored value of the project brief."""
    for item in (lead.project_brief or {}).get("items") or []:
        tool = spec()["tools"].get(item["tool"], {})
        title = label(tool.get("title"), locale, item["tool"])
        for fact in item.get("facts") or []:
            rule = tool.get("facts", {}).get(fact["key"], {})
            words = fact_text(item["tool"], fact["key"], fact.get("value"), locale)
            # A key the contract no longer has may have been an amount: it stays with the staff notes.
            staff = not rule or bool(rule.get("money")) or rule.get("unit") in SCENARIO_UNITS
            yield (
                title,
                item.get("version", "-"),
                label(rule.get("label"), locale, fact["key"]),
                fact["origin"],
                staff,
                words,
            )


def _client_sections(lead: Lead, opportunity: LeadOpportunity | None, locale: str) -> dict[str, Any]:
    """Need, facts, support and open questions, only from what the client sent or staff recorded.

    Calculated and indicative values and every amount are left to the staff notes: an estimate of a tool never becomes
    a line the client could read as a promise.
    """
    t = _TEXT[locale]
    brief = lead.project_brief or {}
    need: list[str] = []
    if opportunity and opportunity.problem_summary:
        need.append(t["problem"].format(value=opportunity.problem_summary))
    if brief.get("goal"):
        need.append(t["goal"].format(value=label(spec()["goals"].get(brief["goal"]), locale, brief["goal"])))
    facts: list[str] = []
    if platform := _form("platform", lead.platform, locale):
        facts.append(t["platform"].format(value=platform))
    if lead.website_url:
        facts.append(t["website"].format(value=lead.website_url))
    if timeline := _form("timeline", lead.timeline, locale):
        facts.append(t["timeline"].format(value=timeline))
    for key in brief.get("constraints") or []:
        facts.append(t["constraint"].format(value=label(spec()["constraints"].get(key), locale, key)))
    for _tool, _version, name, origin, staff, words in _brief_facts(lead, locale):
        if origin == "entered" and not staff:
            facts.append(f"{name}: {words}")
    support = [t["support"].format(value=value) for value in configured.aftercare(lead, locale)]
    return {
        "need": _paragraphs(need) or t["need_missing"],
        "facts": [fact[:500] for fact in facts[:40]] or [t["facts_missing"]],
        "support": support[:40] or [t["support_missing"]],
        "questions": [question.text[:500] for question in questions.open_questions(lead)[:40]],
    }


def staff_notes(lead: Lead) -> str:
    """What a person needs while pricing and the client must not read as an offer: budget, results, missing prices."""
    locale = lead.locale if lead.locale in _TEXT else "bg"
    t = _TEXT[locale]
    lines: list[str] = []
    if budget := _form("budget", lead.budget_range, locale):
        lines.append(t["budget"].format(value=budget))
    unpriced = configured.unpriced(lead, locale)
    if unpriced:
        lines.append(t["unpriced"].format(value=", ".join(unpriced)))
    for tool, version, name, origin, staff, words in _brief_facts(lead, locale):
        if origin != "entered" or staff:
            origin_words = t["origins"].get(origin, origin)
            lines.append(
                t["tool_value"].format(tool=tool, origin=origin_words, label=name, value=words, version=version)
            )
    if not lines:
        return ""
    kept: list[str] = [t["internal"]]
    for index, line in enumerate(lines):
        if sum(len(text) + 1 for text in kept) + len(line) > NOTES_LIMIT - 100:
            kept.append(t["more"].format(count=len(lines) - index))
            break
        kept.append(line)
    return "\n".join(kept)


def generate(
    lead: Lead, opportunity: LeadOpportunity | None, kind: ProposalKind, *, client_sections: bool = False
) -> ProposalContent:
    """A first draft for a person to complete; nothing commercial and nothing beyond the record.

    `client_sections` adds need, facts, support and open questions (PROPOSAL_DOCUMENTS_ENABLED).
    """
    locale = lead.locale if lead.locale in _TEXT else "bg"
    t = _TEXT[locale]
    placeholder = PLACEHOLDER[locale]
    o = opportunity
    # A lead from the project configurator or the quote basket brings its own facts: the package, what the client
    # chose and what needs an assessment (app/opportunities/configured.py). Still nothing commercial.
    configured_sections = configured.sections(lead, locale) or {}
    scope_parts = [(o.scope_summary if o else None) or configured_sections.get("scope") or t["scope_missing"]]
    added = _client_sections(lead, o, locale) if client_sections else {}
    if o and o.problem_summary and not client_sections:
        scope_parts.append(t["problem"].format(value=o.problem_summary))
    if o and o.technical_constraints:
        scope_parts.append(t["constraints"].format(value=o.technical_constraints))
    assumptions = list(t["assumptions"]) + [
        item for item in configured_sections.get("assumptions", []) if item not in t["assumptions"]
    ]
    if o and o.recommended_workshop:
        assumptions.append(t["workshop"].format(value=workshop_title(o.recommended_workshop, locale)))
    if o and o.recommended_assessment:
        assumptions.append(t["assessment"].format(value=o.recommended_assessment))
    content: dict[str, Any] = {
        **added,
        "scope": _paragraphs(scope_parts),
        "deliverables": configured_sections.get("deliverables") or t["deliverables"],
        "assumptions": assumptions,
        "exclusions": (configured_sections.get("exclusions", []) + t["exclusions"])[:40],
        "dependencies": configured_sections.get("dependencies") or t["dependencies"],
        "responsibilities": [{"party": p, "item": i} for p, i in t["responsibilities"]],
        "acceptance_criteria": t["acceptance"],
        "milestones": configured_sections.get("milestones")
        or [
            {"title": a, "description": b, "indicative_timing": c}
            for a, b, c in (t["milestones"] if kind == ProposalKind.SOW else t["milestones"][:1])
        ],
        "risks": [{"risk": a, "mitigation": b} for a, b in t["risks"]],
        "commercial": {field: placeholder for field in Commercial.model_fields},
    }
    return ProposalContent.model_validate(content)


def _texts(value: Any) -> list[str]:
    if isinstance(value, str):
        return [value]
    if isinstance(value, list):
        return [text for item in value for text in _texts(item)]
    if isinstance(value, dict):
        return [text for item in value.values() for text in _texts(item)]
    return []


def review(content: ProposalContent) -> list[Finding]:
    """Review warnings; `blocking` ones prevent approval."""
    data = content.sections()
    findings: list[Finding] = []
    commercial = data["commercial"]
    if any(_PLACEHOLDER_RE.search(v or "") for v in commercial.values()):
        findings.append(Finding(code="commercial_placeholder", section="commercial", blocking=True))
    if not (commercial["pricing_basis"] or "").strip():
        findings.append(Finding(code="commercial_missing", section="commercial", blocking=True))
    for section in SECTIONS:
        texts = _texts(data[section])
        joined = "\n".join(texts)
        if section != "commercial" and section not in ADDED_SECTIONS and not joined.strip():
            findings.append(Finding(code="empty_section", section=section, blocking=False))
        if _GUARANTEE_RE.search(joined):
            findings.append(Finding(code="guarantee_wording", section=section, blocking=False))
        if _SIGNATURE_RE.search(joined):
            findings.append(Finding(code="signature_wording", section=section, blocking=False))
        if section != "commercial" and _PRICE_RE.search(joined):
            findings.append(Finding(code="price_outside_commercial", section=section, blocking=False))
        if _STAFFING_RE.search(joined):
            findings.append(Finding(code="staffing_claim", section=section, blocking=False))
    if data["questions"]:
        # Nothing stops staff from sending an offer with open questions; they only have to say that they saw them.
        findings.append(Finding(code="open_questions", section="questions", blocking=False))
    # Placeholders anywhere else are fine in a draft, but an approved document must be complete.
    for section in SECTIONS:
        if section != "commercial" and _PLACEHOLDER_RE.search("\n".join(_texts(data[section]))):
            findings.append(Finding(code="unfilled_placeholder", section=section, blocking=True))
    return findings


def missing_sections(content: ProposalContent) -> list[str]:
    """Sections nobody has filled in: empty, or still holding a bracketed hint. No open question is not a gap."""
    data = content.sections()
    missing = []
    for section in SECTIONS:
        joined = "\n".join(_texts(data[section]))
        if section != "questions" and (not joined.strip() or _PLACEHOLDER_RE.search(joined)):
            missing.append(section)
    return missing


def _normal(stored: dict[str, Any]) -> dict[str, Any]:
    return ProposalContent.model_validate(stored).sections()


def changed_sections(previous: dict[str, Any] | None, current: dict[str, Any]) -> list[str]:
    now = _normal(current)
    if previous is None:
        return [section for section in SECTIONS if section not in ADDED_SECTIONS or now[section]]
    before = _normal(previous)
    return [section for section in SECTIONS if before[section] != now[section]]


# --------------------------------------------------------------------------- differences between two versions


def _list_change(group: str, section: str, before: list[DiffItem], after: list[DiffItem], field: str | None = None):
    if before == after:
        return None
    keys = [Counter((item.label, item.text) for item in items) for items in (before, after)]
    removed, added = keys[0] - keys[1], keys[1] - keys[0]
    return DiffChange(
        group=group,  # type: ignore[arg-type]
        section=section,
        field=field,
        added=[DiffItem(label=label, text=text) for label, text in added.elements()],
        removed=[DiffItem(label=label, text=text) for label, text in removed.elements()],
        reordered=not added and not removed,
    )


def _items(section: str, value: list[Any]) -> list[DiffItem]:
    if section == "responsibilities":
        return [DiffItem(label=row["party"], text=row["item"]) for row in value]
    if section == "milestones":
        return [DiffItem(label=row["title"], text=row["description"]) for row in value]
    if section == "risks":
        return [DiffItem(label=row["risk"], text=row["mitigation"]) for row in value]
    return [DiffItem(text=row) for row in value]


def differences(
    before: ProposalContent, after: ProposalContent, notes_before: str = "", notes_after: str = ""
) -> list[DiffChange]:
    """Every difference, sorted into what it means for the client: the work, the money, the dates; staff notes apart."""
    old, new = before.sections(), after.sections()
    changes: list[DiffChange | None] = []
    for section in SECTIONS:
        if section == "commercial":
            continue
        if isinstance(new[section], str):
            if old[section] != new[section]:
                changes.append(DiffChange(group="scope", section=section, before=old[section], after=new[section]))
        else:
            changes.append(_list_change("scope", section, _items(section, old[section]), _items(section, new[section])))
    for field in ("pricing_basis", "payment_terms", "notes", "validity"):
        if old["commercial"][field] != new["commercial"][field]:
            changes.append(
                DiffChange(
                    group="date" if field == "validity" else "price",
                    section="commercial",
                    field=field,
                    before=old["commercial"][field],
                    after=new["commercial"][field],
                )
            )
    timing = [
        [DiffItem(label=row["title"], text=row["indicative_timing"]) for row in rows if row["indicative_timing"]]
        for rows in (old["milestones"], new["milestones"])
    ]
    changes.append(_list_change("date", "milestones", timing[0], timing[1], field="indicative_timing"))
    if notes_before != notes_after:
        changes.append(DiffChange(group="internal", section="internal_notes", before=notes_before, after=notes_after))
    order = ("price", "date", "scope", "internal")
    return sorted((change for change in changes if change is not None), key=lambda change: order.index(change.group))
