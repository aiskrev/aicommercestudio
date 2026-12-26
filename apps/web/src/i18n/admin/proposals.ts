import type { Locale } from "@/i18n/config";

/** Versions, comparison and documents of a proposal (docs/OPPORTUNITY_WORKFLOW.md, docs/QUOTATIONS.md). */
const bg = {
  sections: {
    need: "Нужда на клиента",
    facts: "Какво знаем от клиента (по едно на ред)",
    support: "Поддръжка след предаването (по едно на ред)",
    questions: "Въпроси, които чакат отговор (по един на ред)",
  } as Record<string, string>,
  findingCodes: { open_questions: "Има въпроси без отговор. Клиентът ще ги види в офертата." } as Record<string, string>,
  missing: "Още не са попълнени: {sections}. Документът за клиента ги пропуска.",
  notes: "Вътрешни бележки към версията",
  notesHint: "Само за екипа: бюджет, изчисления и съмнения. Не влизат в офертата и в документа за клиента.",
  supersedes: "Нова версия на одобрено предложение. Докато не я одобрите и публикувате, за клиента важи предишната.",
  compare: {
    title: "Сравнение на версии",
    from: "От версия",
    to: "До версия",
    run: "Сравнете",
    none: "Няма разлики.",
    groups: { price: "Цена и плащане", date: "Срокове и валидност", scope: "Обхват и условия", internal: "Вътрешни бележки" } as Record<string, string>,
    before: "Било",
    after: "Стана",
    added: "Добавено",
    removed: "Премахнато",
    reordered: "Само подредбата е различна.",
    empty: "(празно)",
    parties: { client: "Клиентът", provider: "Изпълнителят", shared: "Общо" } as Record<string, string>,
  },
  document: {
    title: "Документ (PDF)",
    lead: "Създава се от записаната версия. Нищо не се изпраща.",
    client: "За клиента",
    internal: "За екипа, с вътрешните бележки",
  },
  revise: {
    action: "Нова версия",
    lead: "Одобрената версия не се променя. Създава се чернова, която минава през нов преглед и одобрение.",
    created: "Черновата на новата версия е в списъка с предложения.",
  },
  replaced: "заменена с нова версия",
  replacedLine: "Старият линк казва на клиента, че има нова версия, и вече не приема отговор.",
  otherLive: {
    other_quotation_live: "По това запитване вече има отворена оферта. Изберете какво да стане с нея.",
    earlier_accepted: "Клиентът е приел предишната версия. Публикувайте новата само ако двете остават в сила.",
    replace: "Заменете отворената",
    keep: "Оставете и двете",
  },
  errors: {
    opportunity_stale: "Записът е променен от друг служител. Презаредете и опитайте отново.",
    sections_disabled: "Тези раздели още не са включени.",
    proposal_not_approved: "Предложението трябва да е одобрено.",
    revision_exists: "Вече се подготвя нова версия на това предложение.",
    revision_newer: "Вече има по-нова одобрена версия. Продължете от нея.",
  } as Record<string, string>,
};

const en: typeof bg = {
  sections: {
    need: "The client's need",
    facts: "What we know from the client (one per line)",
    support: "Support after the handover (one per line)",
    questions: "Questions waiting for an answer (one per line)",
  },
  findingCodes: { open_questions: "There are open questions. The client will see them in the quotation." },
  missing: "Not filled in yet: {sections}. The client's document leaves them out.",
  notes: "Internal notes to the version",
  notesHint: "Staff only: budget, calculations and doubts. They are not part of the quotation or the client's document.",
  supersedes: "A new version of an approved proposal. Until you approve and publish it, the earlier one stands for the client.",
  compare: {
    title: "Compare versions",
    from: "From version",
    to: "To version",
    run: "Compare",
    none: "No differences.",
    groups: { price: "Price and payment", date: "Dates and validity", scope: "Scope and terms", internal: "Internal notes" },
    before: "Before",
    after: "After",
    added: "Added",
    removed: "Removed",
    reordered: "Only the order is different.",
    empty: "(empty)",
    parties: { client: "The client", provider: "The provider", shared: "Shared" },
  },
  document: {
    title: "Document (PDF)",
    lead: "Made from the stored version. Nothing is sent.",
    client: "For the client",
    internal: "For staff, with the internal notes",
  },
  revise: {
    action: "New version",
    lead: "The approved version does not change. A draft is created that goes through a new review and approval.",
    created: "The draft of the new version is in the list of proposals.",
  },
  replaced: "replaced by a new version",
  replacedLine: "The old link tells the client that there is a newer version and no longer takes an answer.",
  otherLive: {
    other_quotation_live: "This enquiry already has an open quotation. Choose what happens to it.",
    earlier_accepted: "The client has accepted the earlier version. Publish the new one only if both stay in force.",
    replace: "Replace the open one",
    keep: "Keep both",
  },
  errors: {
    opportunity_stale: "Someone else has changed the record. Reload and try again.",
    sections_disabled: "These sections are not switched on yet.",
    proposal_not_approved: "The proposal must be approved.",
    revision_exists: "A new version of this proposal is already being prepared.",
    revision_newer: "There is already a newer approved version. Continue from it.",
  },
};

export const proposalTexts: Record<Locale, typeof bg> = { bg, en };
