import type { Locale } from "@/core/content";
import type { ProjectKind } from "@/data/projects";
import { BRIEF_STEPS, type Question, UNKNOWN } from "@/features/brief/questions";

export const SUMMARY_KEYS = ["goals", "scope", "dependencies", "open", "next"] as const;
export type SummaryKey = (typeof SUMMARY_KEYS)[number];
export type Answer = string | string[];
export interface Brief {
  answers: Record<string, Answer>;
  /** Text the user rewrote; it replaces the generated text of that part in every language. */
  edited: Partial<Record<SummaryKey, string>>;
  step?: number;
}

/** Tolerates anything that was stored before. */
export function toBrief(raw: unknown): Brief {
  const value = (raw && typeof raw === "object" ? raw : {}) as Partial<Brief>;
  return { answers: { ...(value.answers ?? {}) }, edited: { ...(value.edited ?? {}) }, step: value.step };
}

const isAnswered = (answer: Answer | undefined) => (Array.isArray(answer) ? answer.length > 0 : Boolean(answer?.trim()));
const isUnknown = (answer: Answer | undefined) => (Array.isArray(answer) ? answer.includes(UNKNOWN) : answer === UNKNOWN);

export function isVisible(question: Question, answers: Brief["answers"]): boolean {
  if (!question.showIf) return true;
  const answer = answers[question.showIf.id];
  return question.showIf.anyOf.some((key) => (Array.isArray(answer) ? answer.includes(key) : answer === key));
}

export const visibleQuestions = (kind: ProjectKind, answers: Brief["answers"]): Question[] =>
  BRIEF_STEPS[kind].flatMap((step) => step.questions).filter((q) => isVisible(q, answers));

export function progress(kind: ProjectKind, brief: Brief): { done: number; total: number } {
  const questions = visibleQuestions(kind, brief.answers);
  return { done: questions.filter((q) => isAnswered(brief.answers[q.id])).length, total: questions.length };
}

/** Single choice; "I don't know" and other options exclude each other in a multiple choice. */
export function choose(question: Question, current: Answer | undefined, key: string): Answer {
  if (question.type !== "multi") return current === key ? "" : key;
  const list = Array.isArray(current) ? current : [];
  if (list.includes(key)) return list.filter((k) => k !== key);
  return key === UNKNOWN ? [UNKNOWN] : [...list.filter((k) => k !== UNKNOWN), key];
}

function answerText(question: Question, answer: Answer, locale: Locale): string {
  if (question.type === "text") return String(answer).trim();
  const keys = Array.isArray(answer) ? answer : [answer];
  return (question.options ?? []).filter((option) => keys.includes(option.key)).map((option) => option.text[locale]).join(", ");
}

const NEXT: Record<ProjectKind, Record<Locale, string[]>> = {
  website: {
    bg: ["Съберете текстове, снимки и достъп до домейна.", "Посочете кой одобрява съдържанието.", "Обсъдете обхвата и поискайте писмена оферта."],
    en: ["Collect texts, photos and domain access.", "Name who approves the content.", "Discuss the scope and ask for a written quote."],
  },
  store: {
    bg: ["Подгответе примерен файл с продукти и варианти.", "Опишете правилата за доставка и връщане.", "Проверете какъв обмен позволява складовата система."],
    en: ["Prepare a sample file with products and variants.", "Describe the delivery and return rules.", "Check what exchange the warehouse system allows."],
  },
  automation: {
    bg: ["Измерете обема и времето за една седмица.", "Изчислете ефекта в ROI калкулатора.", "Съберете примери за изключенията."],
    en: ["Measure volume and time for one week.", "Calculate the effect in the ROI calculator.", "Collect examples of the exceptions."],
  },
  support: {
    bg: ["Запишете кога се появява проблемът и какво вижда клиентът.", "Проверете дали има скорошен архив.", "Уточнете кой дава достъп. Не изпращайте пароли в запитването."],
    en: ["Note when the problem appears and what the customer sees.", "Check that there is a recent backup.", "Agree who gives access. Do not send passwords in the request."],
  },
};

export interface SummaryOptions { unanswered: (question: string) => string; services?: string[] }

/** The summary as lists of lines. An edited part is returned exactly as the user wrote it. */
export function summarise(kind: ProjectKind, brief: Brief, locale: Locale, options: SummaryOptions): Record<SummaryKey, string[]> {
  const out: Record<SummaryKey, string[]> = { goals: [], scope: [], dependencies: [], open: [], next: [...NEXT[kind][locale]] };
  for (const question of visibleQuestions(kind, brief.answers)) {
    const answer = brief.answers[question.id];
    if (!isAnswered(answer) || isUnknown(answer)) {
      out.open.push(options.unanswered(question.label[locale]));
      continue;
    }
    const text = answerText(question, answer, locale);
    if (text) out[question.part].push(`${question.label[locale]} ${text}`);
  }
  out.scope.push(...(options.services ?? []));
  for (const key of SUMMARY_KEYS) {
    const edited = brief.edited[key];
    if (edited !== undefined) out[key] = edited.split("\n").map((line) => line.trim()).filter(Boolean);
  }
  return out;
}

export const hasBriefContent = (brief: Brief): boolean =>
  Object.values(brief.answers).some(isAnswered) || Object.values(brief.edited).some((text) => text?.trim());
