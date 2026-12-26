import type { Locale } from "@/core/content";
import { type Brief, factText, includedFacts, readBrief } from "@/core/generated/project-brief";
import type { BriefSpec, Origin, Text } from "@/core/generated/project-brief-spec";
import contract from "@/core/generated/project-brief-spec.json";
import type { Store, ToolRecord } from "@/data/projects";
import { uiText } from "@/i18n";

/** The website's contract (docs/PROJECT_BRIEF.md), limited to the tools of the app. */
export const briefSpec = contract as unknown as BriefSpec;

/** The chosen results are kept with their project, in the same encrypted file as everything else. */
export const toEnquiryBrief = (record: ToolRecord | undefined): Brief => readBrief(record?.draft, briefSpec);

export function changeBrief(store: Store, projectId: string, change: (brief: Brief) => Brief): void {
  store.saveDraft(projectId, "enquiry", change(toEnquiryBrief(store.records(projectId).enquiry)));
}

export interface BriefLine { key: string; label: string; value: string; origin?: Origin }
export interface BriefGroup { key: string; title: string; lines: BriefLine[] }

/** Exactly what is copied, shared or sent: the lines left out are not here. */
export function briefGroups(brief: Brief, locale: Locale): BriefGroup[] {
  const t = uiText(locale).enquiry;
  const names = (keys: string[], from: Record<string, Text>) => keys.map((key) => from[key]?.[locale] ?? key).join(", ");
  const choices: BriefLine[] = [
    { key: "goal", label: t.goal, value: names(brief.goal ? [brief.goal] : [], briefSpec.goals) },
    { key: "nextStep", label: t.nextStep, value: names(brief.nextStep ? [brief.nextStep] : [], briefSpec.nextSteps) },
    { key: "constraints", label: t.constraints, value: names(brief.constraints, briefSpec.constraints) },
    { key: "questions", label: t.questions, value: names(brief.questions, briefSpec.questions) },
  ].filter((line) => line.value);
  const results = brief.items.map((item): BriefGroup => {
    const rules = briefSpec.tools[item.tool];
    return {
      key: item.tool,
      title: rules.title[locale],
      lines: includedFacts(item).map(([key, fact]) => ({ key, label: rules.facts[key].label[locale], value: factText(rules.facts[key], fact.value, locale), origin: fact.origin })),
    };
  });
  return [{ key: "choices", title: t.wishes, lines: choices }, ...results].filter((group) => group.lines.length > 0);
}

export const lineText = (line: BriefLine, locale: Locale): string =>
  line.origin ? `${line.value} (${uiText(locale).enquiry.origins[line.origin]})` : line.value;

/** Amounts of money among the chosen results: those included now, or all that could be. */
export const hasAmounts = (brief: Brief, onlyIncluded: boolean): boolean =>
  brief.items.some((item) => Object.entries(item.facts).some(([key, fact]) => briefSpec.tools[item.tool].facts[key].money && !(onlyIncluded && fact.off)));
