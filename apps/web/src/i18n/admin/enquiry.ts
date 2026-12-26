import type { Locale } from "@/i18n/config";

/** Where an enquiry came from and how its parts are told apart (docs/PROJECT_BRIEF.md). */
const bg = {
  sources: {
    website_contact_form: "Контактна форма",
    solution_builder: "Конструктор на AI решение",
    engineering_assessment: "Инженерна оценка",
    project_configurator: "Конфигуратор на проект",
    quote_basket: "Кошница за оферта",
  } as Record<string, string>,
  service: "Избрана услуга",
  source: "Източник",
  formatVersion: "Формат на резюмето",
  staffNotes: "Бележките на екипа са отделно, в „Бележки“. Клиентът не ги е писал и не ги вижда.",
  namesMissing: "Имената на полетата не се заредиха. Показани са записаните ключове.",
};

const en: typeof bg = {
  sources: {
    website_contact_form: "Contact form",
    solution_builder: "AI solution builder",
    engineering_assessment: "Engineering assessment",
    project_configurator: "Project configurator",
    quote_basket: "Quote basket",
  },
  service: "Chosen service",
  source: "Source",
  formatVersion: "Summary format",
  staffNotes: "Staff notes are separate, under “Notes”. The client did not write them and does not see them.",
  namesMissing: "The field names did not load. The stored keys are shown.",
};

export const enquiryTexts: Record<Locale, typeof bg> = { bg, en };
