import type { Locale } from "@/i18n/config";
import type { BriefSpec, FactSpec, Origin } from "@/lib/project-brief-spec";

/**
 * The project brief: results of several tools that the visitor chose to keep together and may attach to an enquiry
 * (docs/PROJECT_BRIEF.md). Pure functions only; the browser copy lives in lib/project-brief-store.ts and the shared
 * contract in lib/project-brief-spec.json. Nothing here sends anything.
 */
export type FactValue = number | string | string[] | null;
export interface BriefFact {
  value: FactValue;
  origin: Origin;
  /** The visitor left this line out: it stays on this device and is not sent. */
  off?: boolean;
}
export type FactMap = Record<string, BriefFact>;
/** What a tool hands over: a value, or a value with its origin when it is not the usual one. */
export type FactInput = Record<string, FactValue | undefined | { value: FactValue; origin: Origin }>;

export interface BriefItem {
  tool: string;
  version: string;
  facts: FactMap;
}
export interface Brief {
  goal?: string;
  nextStep?: string;
  constraints: string[];
  questions: string[];
  items: BriefItem[];
}

export const EMPTY_BRIEF: Brief = { constraints: [], questions: [], items: [] };
export const isEmptyBrief = (brief: Brief) =>
  !brief.goal && !brief.nextStep && brief.constraints.length === 0 && brief.questions.length === 0 && brief.items.length === 0;

/** Results travel with two decimals: more would only pretend to be precise. */
const round = (value: number) => Math.round(value * 100) / 100;

function validValue(rule: FactSpec, value: FactValue): boolean {
  if (value === null) return rule.none !== undefined;
  if (rule.type === "number") {
    return typeof value === "number" && Number.isFinite(value) && value >= rule.min! && value <= rule.max! && (!rule.integer || Number.isInteger(value));
  }
  if (rule.type === "choice") return typeof value === "string" && Object.hasOwn(rule.options!, value);
  return Array.isArray(value) && value.length > 0 && value.length <= rule.maxItems! && new Set(value).size === value.length && value.every((v) => Object.hasOwn(rule.options!, v));
}

/** Keeps only what the contract knows, with its origin; lines that are optional start left out. */
export function toItem(spec: BriefSpec, tool: string, input: FactInput): BriefItem | null {
  const rules = spec.tools[tool];
  if (!rules) return null;
  const facts: FactMap = {};
  for (const [key, rule] of Object.entries(rules.facts)) {
    const given = input[key];
    if (given === undefined) continue;
    const wrapped = given !== null && typeof given === "object" && !Array.isArray(given);
    const raw = wrapped ? given.value : given;
    const origin = wrapped && rule.origins.includes(given.origin) ? given.origin : rule.origins[0];
    const value = typeof raw === "number" ? round(raw) : Array.isArray(raw) ? raw.slice(0, rule.maxItems) : raw;
    if (validValue(rule, value)) facts[key] = { value, origin, ...(rule.optIn ? { off: true } : {}) };
  }
  return Object.keys(facts).length > 0 ? { tool, version: rules.version, facts } : null;
}

/** Adds a result or replaces the earlier one of the same tool; the lines the visitor left out stay left out. */
export function withItem(brief: Brief, item: BriefItem): Brief {
  const earlier = brief.items.find((existing) => existing.tool === item.tool);
  const facts = Object.fromEntries(
    Object.entries(item.facts).map(([key, fact]): [string, BriefFact] => {
      const before = earlier?.facts[key];
      return [key, before ? { value: fact.value, origin: fact.origin, ...(before.off ? { off: true } : {}) } : fact];
    }),
  );
  const next = { ...item, facts };
  return { ...brief, items: earlier ? brief.items.map((existing) => (existing.tool === item.tool ? next : existing)) : [...brief.items, next] };
}

export const withoutItem = (brief: Brief, tool: string): Brief => ({ ...brief, items: brief.items.filter((item) => item.tool !== tool) });

export function withFact(brief: Brief, tool: string, key: string, included: boolean): Brief {
  return mapFacts(brief, (item, factKey, fact) => (item.tool === tool && factKey === key ? { value: fact.value, origin: fact.origin, ...(included ? {} : { off: true }) } : fact));
}

/** Leaves every amount of money out (or puts the usual ones back). */
export function withAmounts(brief: Brief, spec: BriefSpec, included: boolean): Brief {
  return mapFacts(brief, (item, key, fact) => {
    const rule = spec.tools[item.tool]?.facts[key];
    if (!rule?.money) return fact;
    return { value: fact.value, origin: fact.origin, ...(included && !rule.optIn ? {} : { off: true }) };
  });
}

function mapFacts(brief: Brief, change: (item: BriefItem, key: string, fact: BriefFact) => BriefFact): Brief {
  return {
    ...brief,
    items: brief.items.map((item) => ({ ...item, facts: Object.fromEntries(Object.entries(item.facts).map(([key, fact]) => [key, change(item, key, fact)])) })),
  };
}

/** Whether the tool now shows something else than what was added. */
export function differs(stored: BriefItem, current: BriefItem): boolean {
  if (stored.version !== current.version) return true;
  const keys = new Set([...Object.keys(stored.facts), ...Object.keys(current.facts)]);
  return [...keys].some((key) => JSON.stringify(stored.facts[key]?.value) !== JSON.stringify(current.facts[key]?.value));
}

/** An item made with an older formula or list: it can be read, but should be calculated again before sending. */
export const isOutdated = (spec: BriefSpec, item: BriefItem) => spec.tools[item.tool]?.version !== item.version;

export const includedFacts = (item: BriefItem) => Object.entries(item.facts).filter(([, fact]) => !fact.off);

/** The exact content of the enquiry (apps/api/app/brief/schemas.py), or null when nothing is left to send. */
export function toBriefPayload(brief: Brief, spec: BriefSpec, locale: Locale) {
  const items = brief.items
    .filter((item) => spec.tools[item.tool])
    .map((item) => ({
      tool: item.tool,
      version: item.version,
      facts: includedFacts(item)
        .filter(([key, fact]) => spec.tools[item.tool].facts[key] && validValue(spec.tools[item.tool].facts[key], fact.value))
        .map(([key, fact]) => ({ key, origin: fact.origin, value: fact.value })),
    }))
    .filter((item) => item.facts.length > 0);
  const payload = {
    schema_version: spec.version,
    locale,
    ...(brief.goal ? { goal: brief.goal } : {}),
    ...(brief.nextStep ? { next_step: brief.nextStep } : {}),
    constraints: brief.constraints,
    open_questions: brief.questions,
    items,
  };
  const empty = items.length === 0 && !brief.goal && !brief.nextStep && brief.constraints.length === 0 && brief.questions.length === 0;
  return empty ? null : payload;
}

// ---------------------------------------------------------------------------------- reading stored data

const strings = (value: unknown, allowed: Record<string, unknown>) =>
  Array.isArray(value) ? [...new Set(value)].filter((v): v is string => typeof v === "string" && Object.hasOwn(allowed, v)) : [];

/** Rebuilds a brief from storage. Everything unknown, damaged or no longer in the contract is dropped. */
export function readBrief(raw: unknown, spec: BriefSpec): Brief {
  if (!raw || typeof raw !== "object") return EMPTY_BRIEF;
  const data = raw as Record<string, unknown>;
  const key = (value: unknown, allowed: Record<string, unknown>) => (typeof value === "string" && Object.hasOwn(allowed, value) ? value : undefined);
  const items: BriefItem[] = [];
  for (const entry of Array.isArray(data.items) ? data.items : []) {
    const rules = spec.tools[(entry as BriefItem)?.tool];
    const { tool, version, facts } = (entry ?? {}) as BriefItem;
    if (!rules || typeof version !== "string" || !facts || typeof facts !== "object" || items.some((item) => item.tool === tool)) continue;
    const kept = Object.entries(facts).filter(([k, fact]) => rules.facts[k] && fact && rules.facts[k].origins.includes(fact.origin) && validValue(rules.facts[k], fact.value));
    if (kept.length > 0) items.push({ tool, version, facts: Object.fromEntries(kept) });
  }
  return {
    goal: key(data.goal, spec.goals),
    nextStep: key(data.nextStep, spec.nextSteps),
    constraints: strings(data.constraints, spec.constraints),
    questions: strings(data.questions, spec.questions),
    items,
  };
}

// ---------------------------------------------------------------------------------- words

const UNITS: Record<Locale, Partial<Record<NonNullable<FactSpec["unit"]>, string>>> = {
  bg: { tasks_month: "задачи/мес.", minutes: "мин", hours_month: "ч/мес.", eur: "€", eur_hour: "€/ч", eur_month: "€/мес.", eur_year: "€/год.", percent: "%", months: "мес.", score: "от 100" },
  en: { tasks_month: "tasks/month", minutes: "min", hours_month: "h/month", eur: "€", eur_hour: "€/h", eur_month: "€/month", eur_year: "€/year", percent: "%", months: "months", score: "out of 100" },
};

export function factText(rule: FactSpec | undefined, value: FactValue | undefined, locale: Locale): string {
  if (value === null || value === undefined) return rule?.none?.[locale] ?? "–";
  if (Array.isArray(value)) return value.map((key) => rule?.options?.[key]?.[locale] ?? key).join(", ");
  if (typeof value === "string") return rule?.options?.[value]?.[locale] ?? value;
  const number = new Intl.NumberFormat(locale === "en" ? "en-IE" : "bg-BG", { maximumFractionDigits: 2, useGrouping: "always" as never }).format(value);
  return `${number} ${(rule?.unit && UNITS[locale][rule.unit]) || ""}`.trim();
}
