"""A proposed next question to the client, assembled from what the enquiry leaves open.

Deterministic: the open questions of the project brief, the parts of a configured project that have no published
price, and the facts a first answer usually needs and the enquiry does not carry. No model is called, nothing about the
client is inferred, and the text contains no price, no date and no promise. A person copies it or approves its wording;
sending it is always done by the person.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

from app.brief.spec import label, spec
from app.models import InquiryType, Lead
from app.opportunities import configured

MAX_QUESTIONS = 3

_BRIEF = {
    "scope": (
        "Кои са най-важните неща, които новото решение трябва да прави, и какво може да остане за по-късно?",
        "What are the most important things the new solution has to do, and what can wait?",
    ),
    "system_access": (
        "С кои системи трябва да работим и има ли достъп до тях, например API или експорт на данни?",
        "Which systems do we need to work with, and is there access to them, for example an API or a data export?",
    ),
    "volume": (
        "Какъв е приблизителният обем: колко поръчки, документа или задачи се обработват на месец?",
        "What is the approximate volume: how many orders, documents or tasks are processed per month?",
    ),
    "data_quality": (
        "Къде се пазят данните в момента и има ли липсващи, повтарящи се или остарели записи?",
        "Where is the data kept now, and are there missing, repeated or outdated records?",
    ),
    "migration": (
        "Какво трябва да се прехвърли от сегашното решение: продукти, клиенти, поръчки, съдържание?",
        "What has to be moved from the current solution: products, customers, orders, content?",
    ),
    "approval": (
        "Кой взема решението от Ваша страна и кой ще участва в проекта?",
        "Who makes the decision on your side, and who will take part in the project?",
    ),
    "support": (
        "Кой ще се грижи за решението след пускането: Ваш екип или търсите поддръжка?",
        "Who will look after the solution after launch: your own team, or are you looking for support?",
    ),
    "cost": (
        "Има ли бюджет, в който трябва да се вместим, или предпочитате първо да уточним обхвата?",
        "Is there a budget we have to stay within, or would you rather settle the scope first?",
    ),
}
# The questions that change the answer most come first.
_BRIEF_ORDER = ("scope", "system_access", "volume", "data_quality", "migration", "approval", "support", "cost")

_TEXT = {
    "bg": {
        "intro": "Здравейте,\n\nблагодарим за запитването. За да Ви отговорим точно, имаме нужда от още малко "
        "информация:",
        "intro_one": "Здравейте,\n\nблагодарим за запитването. За да Ви отговорим точно, имаме един въпрос:",
        "unpriced": "В заявката има неща, които трябва да уточним преди оферта: {values}. Можете ли да опишете "
        "накратко какво очаквате при тях?",
        "website": "Имате ли сайт или магазин в момента и какъв е адресът му?",
        "timeline": "Има ли дата, до която решението Ви е нужно?",
        "deadline": "Отбелязали сте твърд краен срок. Коя е датата и какво трябва да е готово дотогава?",
    },
    "en": {
        "intro": "Hello,\n\nthank you for your enquiry. To give you an accurate answer, we need a little more "
        "information:",
        "intro_one": "Hello,\n\nthank you for your enquiry. To give you an accurate answer, we have one question:",
        "unpriced": "Some parts of the request need to be clarified before a quotation: {values}. Could you briefly "
        "describe what you expect from them?",
        "website": "Do you have a website or a store now, and what is its address?",
        "timeline": "Is there a date by which you need the solution?",
        "deadline": "You marked a fixed deadline. What is the date, and what has to be ready by then?",
    },
}


@dataclass(frozen=True)
class Question:
    code: str
    source: Literal["brief", "unpriced", "missing"]
    text: str


def language(lead: Lead) -> Literal["bg", "en"]:
    return "en" if lead.locale == "en" else "bg"


def open_questions(lead: Lead) -> list[Question]:
    """Everything the enquiry leaves open, the most useful first."""
    locale = language(lead)
    words = _TEXT[locale]
    brief = lead.project_brief or {}
    found: list[Question] = []
    if "fixed_deadline" in (brief.get("constraints") or []):
        found.append(Question("deadline", "brief", words["deadline"]))
    asked = [key for key in brief.get("open_questions") or [] if isinstance(key, str)]
    for key in sorted(asked, key=lambda key: _BRIEF_ORDER.index(key) if key in _BRIEF_ORDER else len(_BRIEF_ORDER)):
        if key in _BRIEF:
            text = _BRIEF[key][1 if locale == "en" else 0]
        else:
            # A key of a newer or older list: its own label, never dropped in silence.
            text = f"{label(spec()['questions'].get(key), locale, key)}?"
        found.append(Question(key, "brief", text))
    unpriced = configured.unpriced(lead, locale)
    if unpriced:
        found.append(Question("unpriced", "unpriced", words["unpriced"].format(values=", ".join(unpriced[:6]))))
    if lead.inquiry_type == InquiryType.QUOTE.value and not lead.website_url:
        found.append(Question("website", "missing", words["website"]))
    if not lead.timeline and not any(question.code == "deadline" for question in found):
        found.append(Question("timeline", "missing", words["timeline"]))
    return found


def draft(lead: Lead) -> tuple[list[Question], str]:
    """At most three questions and the message built from them, in the language of the enquiry."""
    questions = open_questions(lead)[:MAX_QUESTIONS]
    if not questions:
        return [], ""
    words = _TEXT[language(lead)]
    if len(questions) == 1:
        return questions, f"{words['intro_one']}\n\n{questions[0].text}"
    lines = "\n".join(f"{index}. {question.text}" for index, question in enumerate(questions, start=1))
    return questions, f"{words['intro']}\n\n{lines}"
