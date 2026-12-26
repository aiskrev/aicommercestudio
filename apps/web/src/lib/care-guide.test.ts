import { describe, expect, it } from "vitest";

import { getContent } from "@/content";
import { careGuideTexts } from "@/i18n/care-guide";
import { careFacts } from "@/lib/care-brief";
import { BEYOND_PLANS, CARE_OPEN_POINTS, CARE_OUTCOMES, CARE_QUESTIONS, CARE_REASONS, type CareAnswers, type CareResult, isAnswered, questionsFor, recommendCare } from "@/lib/care-guide";
import { CARE_PLANS } from "@/lib/care-plans";
import { careScopes } from "@/lib/care-scopes";
import { toItem } from "@/lib/project-brief";
import { projectBriefSpec } from "@/lib/project-brief-spec";

const TABLE: [string, CareAnswers, Partial<CareResult>][] = [
  [
    "a small website with nothing connected",
    { need: "ongoing", system: "website", integrations: "none", critical: "no", caretaker: "nobody", monitoring: "no" },
    { outcome: "care", plan: "website", level: null, alternative: null, reasons: ["website_plan"], openPoints: ["response_time", "monitoring", "access"] },
  ],
  [
    "a store with an ERP",
    { need: "ongoing", system: "store", platform: "supported", integrations: "some", critical: "yes", caretaker: "supplier", monitoring: "yes" },
    { outcome: "care", plan: "commerce", alternative: "automation", reasons: ["store_plan", "integrations_plan"], openPoints: ["response_time", "integration_owner", "access"] },
  ],
  [
    "a critical AI process connected to other systems, nobody approves its actions",
    { need: "ongoing", system: "ai", integrations: "some", critical: "yes", caretaker: "own_team", monitoring: "yes", approval: "none" },
    { outcome: "ai_managed", plan: null, level: "advanced", alternative: "automation", openPoints: ["response_time", "integration_owner", "access", "human_approval"] },
  ],
  [
    "an AI assistant that the visitor's own team looks after",
    { need: "ongoing", system: "ai", integrations: "none", critical: "no", caretaker: "own_team", monitoring: "yes", approval: "person" },
    { outcome: "ai_managed", level: "essential", alternative: null, reasons: ["ai_plan", "level_essential"] },
  ],
  ["an AI system whose importance is not known", { need: "ongoing", system: "ai", critical: "unknown" }, { outcome: "ai_managed", level: null, reasons: ["ai_plan", "level_open"] }],
  ["a critical website", { need: "ongoing", system: "website", integrations: "none", critical: "yes" }, { outcome: "care", plan: "website", alternative: "security" }],
  [
    "only a review of a website that its own team updates",
    { need: "ongoing", system: "website", focus: "review", integrations: "none", critical: "yes", caretaker: "own_team", monitoring: "yes" },
    { outcome: "care", plan: "security", level: null, alternative: null, reasons: ["security_plan", "review_only"], openPoints: ["response_time", "access"] },
  ],
  [
    "only a review of a store that nobody updates",
    { need: "ongoing", system: "store", platform: "supported", focus: "review", caretaker: "nobody" },
    { outcome: "care", plan: "security", alternative: "commerce", reasons: ["security_plan", "review_only"] },
  ],
  ["only a review of a store on another platform", { need: "ongoing", system: "store", platform: "other", focus: "review" }, { outcome: "care", plan: "security", alternative: null }],
  ["updates and a review", { need: "ongoing", system: "store", platform: "supported", focus: "both", integrations: "some" }, { outcome: "care", plan: "commerce", alternative: "security", reasons: ["store_plan", "review_too"] }],
  ["a review with certification", { need: "ongoing", system: "website", focus: "review", beyond: ["certification"] }, { outcome: "none", plan: null, alternative: "security", reasons: ["beyond_certification"] }],
  ["an integration without AI", { need: "ongoing", system: "automation", integrations: "some" }, { outcome: "care", plan: "automation", alternative: null }],
  ["an application on an own server", { need: "ongoing", system: "cloud_app", integrations: "none" }, { outcome: "care", plan: "cloud" }],
  ["a store on a platform the plan does not name", { need: "ongoing", system: "store", platform: "other" }, { outcome: "none", plan: null, alternative: "cloud", reasons: ["other_platform"] }],
  ["a system the plans do not describe", { need: "ongoing", system: "other" }, { outcome: "none", plan: null, alternative: null, reasons: ["other_system"] }],
  ["round-the-clock duty", { need: "ongoing", system: "store", platform: "supported", beyond: ["round_the_clock"] }, { outcome: "none", plan: null, alternative: "commerce", reasons: ["beyond_round_the_clock"] }],
  ["one broken thing", { need: "repair", system: "store" }, { outcome: "repair", plan: null, alternative: "commerce", reasons: ["one_time_work"] }],
  ["a new feature", { need: "new_work", system: "website" }, { outcome: "development", plan: null, alternative: "website", reasons: ["new_scope"] }],
  ["nothing known", { need: "unknown", system: "unknown" }, { outcome: "none", plan: null, reasons: ["system_unknown", "need_unknown"] }],
];

/** Every combination of answers, with every set of wishes that no plan includes. */
function* everyAnswer(): Generator<CareAnswers> {
  const keys = Object.keys(CARE_QUESTIONS) as (keyof typeof CARE_QUESTIONS)[];
  function* fill(index: number, answers: Record<string, unknown>): Generator<CareAnswers> {
    if (index === keys.length) {
      yield answers as unknown as CareAnswers;
      return;
    }
    const key = keys[index];
    const applies = questionsFor(answers as CareAnswers).includes(key);
    for (const value of applies ? CARE_QUESTIONS[key] : [undefined]) yield* fill(index + 1, value === undefined ? answers : { ...answers, [key]: value });
  }
  for (const beyond of [[], ...BEYOND_PLANS.map((wish) => [wish]), [...BEYOND_PLANS]]) for (const answers of fill(0, {})) yield { ...answers, beyond };
}

describe("the rules", () => {
  it.each(TABLE)("%s", (_, answers, expected) => expect(recommendCare(answers)).toMatchObject(expected));

  it("hold for every combination of answers", () => {
    const outcomes = new Set<string>();
    const plans = new Set<string>();
    const levels = new Set<string>();
    const problems: string[] = [];
    const reasons = new Set<string>();
    const points = new Set<string>();
    for (const answers of everyAnswer()) {
      const result = recommendCare(answers);
      outcomes.add(result.outcome);
      if (result.plan) plans.add(result.plan);
      if (result.level) levels.add(result.level);
      result.reasons.forEach((reason) => reasons.add(reason));
      result.openPoints.forEach((point) => points.add(point));
      const ongoing = answers.need !== "repair" && answers.need !== "new_work";
      const ok =
        (result.outcome === "care") === (result.plan !== null) &&
        (result.level === null || result.outcome === "ai_managed") &&
        result.alternative !== (result.plan ?? "-") &&
        result.reasons.length > 0 &&
        result.openPoints.length > 0 &&
        // What the plans exclude never ends in a plan, and support never comes without the open response time.
        !(ongoing && answers.beyond!.length > 0 && result.outcome !== "none") &&
        !(ongoing && !result.openPoints.includes("response_time")) &&
        !(answers.need === "repair" && result.outcome !== "repair") &&
        !(answers.need === "new_work" && result.outcome !== "development") &&
        // An AI system never gets a plan for websites, stores or integrations.
        !(answers.system === "ai" && result.plan !== null) &&
        // The review of security and speed is recommended only to someone who asked for nothing more.
        (result.plan === "security") === (result.outcome === "care" && answers.focus === "review");
      if (!ok) problems.push(JSON.stringify({ answers, result }));
    }
    expect(problems.slice(0, 3)).toEqual([]);
    expect([...outcomes].sort()).toEqual([...CARE_OUTCOMES].sort());
    // Every published plan and every level can be the recommendation.
    expect([...plans].sort()).toEqual(CARE_PLANS.map((plan) => plan.key).sort());
    expect([...levels].sort()).toEqual(["advanced", "essential", "managed"]);
    expect([...CARE_REASONS].filter((reason) => !reasons.has(reason))).toEqual([]);
    expect([...CARE_OPEN_POINTS].filter((point) => !points.has(point))).toEqual([]);
  });

  it("ignores an answer that no longer applies", () => {
    expect(recommendCare({ need: "ongoing", system: "website", platform: "other", approval: "none" })).toEqual(recommendCare({ need: "ongoing", system: "website" }));
    expect(recommendCare({ need: "repair", system: "store", beyond: ["certification"] }).outcome).toBe("repair");
    // The review was chosen for a website; the visitor then changed the system.
    expect(recommendCare({ need: "ongoing", system: "cloud_app", focus: "review" })).toEqual(recommendCare({ need: "ongoing", system: "cloud_app" }));
  });

  it("needs only the first two answers", () => {
    expect(isAnswered({ need: "ongoing" })).toBe(false);
    expect(isAnswered({ need: "ongoing", system: "ai" })).toBe(true);
    expect(questionsFor({ need: "repair", system: "store" })).toEqual(["need", "system"]);
    expect(questionsFor({ system: "store" })).toContain("platform");
    expect(questionsFor({ system: "website" })).not.toContain("approval");
    expect((["website", "store", "automation", "ai", "cloud_app"] as const).filter((system) => questionsFor({ system }).includes("focus"))).toEqual(["website", "store"]);
  });
});

describe("the published content behind a recommendation", () => {
  it.each(["bg", "en"] as const)("%s: every offer says what is included, excluded, separate and open", (locale) => {
    const content = getContent(locale);
    const scopes = careScopes(content);
    expect(Object.keys(scopes).sort()).toEqual([...CARE_PLANS.map((plan) => plan.key), "ai_managed", "ai_level_essential", "ai_level_managed", "ai_level_advanced"].sort());
    for (const [key, scope] of Object.entries(scopes)) {
      for (const field of ["included", "excluded", "clarify"] as const) expect(scope[field].length, `${key}.${field}`).toBeGreaterThan(0);
      expect(scope.name, key).toBeTruthy();
    }
    const published = JSON.stringify(content);
    for (const { key } of CARE_PLANS) {
      expect(scopes[key].included).toEqual(content.carePlans.plans[key].covers);
      expect(scopes[key].separate.length, key).toBeGreaterThan(0);
      expect(scopes[key].clarify.at(-1), key).toContain(content.carePlans.responseValue);
    }
    for (const level of ["essential", "managed", "advanced"] as const) for (const item of scopes[`ai_level_${level}`].included) expect(published).toContain(JSON.stringify(item).slice(1, -1));
  });

  it("the plan for security and speed is what the guide says it is", () => {
    // The rule rests on these published words: a review for websites and stores, after a first one, without updates.
    const plan = getContent("en").carePlans.plans.security;
    expect(plan.forWho).toBe("Websites and stores after a security and speed review.");
    expect(plan.covers.join(" ")).not.toMatch(/update|fix/i);
    for (const key of ["website", "commerce"] as const) expect(getContent("en").carePlans.plans[key].covers.join(" "), key).toMatch(/update/i);
  });

  it("has words for every key and promises no duty hours, response time or availability", () => {
    for (const locale of ["bg", "en"] as const) {
      const t = careGuideTexts[locale];
      for (const reason of CARE_REASONS) expect(t.reasons[reason], reason).toBeTruthy();
      for (const point of CARE_OPEN_POINTS) expect(t.openPoints[point], point).toBeTruthy();
      for (const outcome of CARE_OUTCOMES) expect(t.outcomes[outcome].title, outcome).toBeTruthy();
      expect(JSON.stringify(t)).not.toMatch(/24\s*\/\s*7|\d+\s*%|\d+\s*(ч\.|часа|мин|hours?|minutes?)|SLA|€/i);
    }
  });
});

describe("hand-over to the enquiry", () => {
  it("every result fits the contract without losing a value", () => {
    const spec = projectBriefSpec();
    for (const [name, answers] of TABLE) {
      const result = recommendCare(answers);
      const item = toItem(spec, "care", careFacts(result))!;
      expect(item.facts.outcome.value, name).toBe(result.outcome);
      expect(item.facts.open_points.value, name).toEqual(result.openPoints);
      expect(item.facts.alternative?.value ?? null, name).toBe(result.alternative);
      expect(item.facts.level?.value ?? null, name).toBe(result.level);
      expect(item.facts.plan?.value, name).toBe(result.plan ?? { ai_managed: "ai_managed", none: "none" }[result.outcome as string]);
    }
  });
});
