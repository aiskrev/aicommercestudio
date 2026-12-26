import type { CarePlanKey } from "@/lib/care-plans";

/**
 * Which support fits (docs/TOTAL_COST_AND_CARE_GUIDE.md). Fixed rules over closed answers: no model, no score, and the
 * same answers always give the same result. "No suitable plan" is a result like the others, and a one-off repair or a
 * new development is never turned into a monthly plan.
 */
export const CARE_GUIDE_ANCHOR = "care-guide";

export const CARE_QUESTIONS = {
  need: ["ongoing", "repair", "new_work", "unknown"],
  system: ["website", "store", "automation", "ai", "cloud_app", "other", "unknown"],
  /** Asked for a store only: the published store plan names two platforms. */
  platform: ["supported", "other", "unknown"],
  /** Asked for a website or a store: the review of security and speed is a plan of its own, without updates and fixes. */
  focus: ["upkeep", "review", "both", "unknown"],
  integrations: ["none", "some", "unknown"],
  critical: ["yes", "no", "unknown"],
  caretaker: ["own_team", "supplier", "nobody", "unknown"],
  monitoring: ["yes", "no", "unknown"],
  /** Asked for an AI system only: who approves what it does. */
  approval: ["person", "none", "unknown"],
} as const;
export type CareQuestion = keyof typeof CARE_QUESTIONS;
export type CareAnswer<K extends CareQuestion> = (typeof CARE_QUESTIONS)[K][number];

/** What no published plan contains (content: carePlans.note, aiManaged.packages.noSlaNote, plan exclusions). */
export const BEYOND_PLANS = ["round_the_clock", "guaranteed_availability", "certification"] as const;
export type BeyondPlans = (typeof BEYOND_PLANS)[number];

export type CareAnswers = { need: CareAnswer<"need">; system: CareAnswer<"system"> } & { [K in Exclude<CareQuestion, "need" | "system">]?: CareAnswer<K> } & {
  beyond?: readonly BeyondPlans[];
};
export type CareDraft = Partial<CareAnswers>;

export const REQUIRED_QUESTIONS = ["need", "system"] as const satisfies readonly CareQuestion[];

/** The questions that apply to the answers so far, in order. */
export function questionsFor(draft: CareDraft): CareQuestion[] {
  if (draft.need === "repair" || draft.need === "new_work") return ["need", "system"];
  const applies: Partial<Record<CareQuestion, boolean>> = {
    platform: draft.system === "store",
    focus: draft.system === "website" || draft.system === "store",
    approval: draft.system === "ai",
  };
  return (Object.keys(CARE_QUESTIONS) as CareQuestion[]).filter((key) => applies[key] ?? true);
}

/** The results, also the values of the anonymous event about a finished guide. */
export const CARE_OUTCOMES = ["care", "ai_managed", "repair", "development", "none"] as const;
export type CareOutcome = (typeof CARE_OUTCOMES)[number];
export type CareOffer = CarePlanKey | "ai_managed";
export type CareLevel = "essential" | "managed" | "advanced";

export const CARE_REASONS = [
  "website_plan",
  "store_plan",
  "automation_plan",
  "cloud_plan",
  "security_plan",
  "review_only",
  "ai_plan",
  "level_essential",
  "level_managed",
  "level_advanced",
  "level_open",
  "integrations_plan",
  "critical_review",
  "review_too",
  "one_time_work",
  "new_scope",
  "other_platform",
  "other_system",
  "system_unknown",
  "need_unknown",
  "beyond_round_the_clock",
  "beyond_guaranteed_availability",
  "beyond_certification",
] as const;
export type CareReason = (typeof CARE_REASONS)[number];

export const CARE_OPEN_POINTS = [
  "response_time",
  "out_of_hours",
  "integration_owner",
  "monitoring",
  "access",
  "scope",
  "human_approval",
  "platform",
  "one_off_repair",
  "new_development",
] as const;
export type CareOpenPoint = (typeof CARE_OPEN_POINTS)[number];

export interface CareResult {
  outcome: CareOutcome;
  /** The published plan, only for the outcome `care`. */
  plan: CarePlanKey | null;
  /** The level of AI Managed Services, only for `ai_managed`; null = it depends on an open answer. */
  level: CareLevel | null;
  /** Another published offer worth looking at: next to the plan, after the repair or the project, or the closest one. */
  alternative: CareOffer | null;
  reasons: CareReason[];
  openPoints: CareOpenPoint[];
}

const PLAN_REASON: Record<CarePlanKey, CareReason> = {
  website: "website_plan",
  commerce: "store_plan",
  automation: "automation_plan",
  cloud: "cloud_plan",
  security: "security_plan",
};

/**
 * The published offer for a kind of system, before anything else is considered. The plan for security and speed is
 * published for websites and stores without naming a platform, and it is only a review: it fits when nothing more is wanted.
 */
function offerFor({ system, platform, focus }: CareAnswers): CareOffer | null {
  if (focus === "review") return "security";
  switch (system) {
    case "website":
      return "website";
    case "store":
      return platform === "other" ? null : "commerce";
    case "automation":
      return "automation";
    case "ai":
      return "ai_managed";
    case "cloud_app":
      return "cloud";
    default:
      return null;
  }
}

function levelFor({ critical, integrations, caretaker }: CareAnswers): CareLevel | null {
  if (critical === undefined || critical === "unknown") return null;
  if (critical === "yes") return integrations === "some" ? "advanced" : "managed";
  return caretaker === "own_team" && integrations === "none" ? "essential" : "managed";
}

export function recommendCare(answers: CareAnswers): CareResult {
  const asked = questionsFor(answers);
  // An answer to a question that no longer applies must not influence the result.
  const given = Object.fromEntries(Object.entries(answers).filter(([key]) => key === "beyond" || asked.includes(key as CareQuestion))) as CareAnswers;
  const offer = offerFor(given);
  const open = new Set<CareOpenPoint>();
  const result = (outcome: CareOutcome, rest: Partial<CareResult>): CareResult => ({
    outcome,
    plan: null,
    level: null,
    alternative: null,
    reasons: [],
    ...rest,
    openPoints: CARE_OPEN_POINTS.filter((point) => open.has(point)),
  });

  open.add("access");
  if (given.system === "unknown" || given.system === "other") open.add("scope");

  if (given.need === "repair") {
    open.add("one_off_repair");
    return result("repair", { alternative: offer, reasons: ["one_time_work"] });
  }
  if (given.need === "new_work") {
    open.add("new_development").add("scope");
    return result("development", { alternative: offer, reasons: ["new_scope"] });
  }

  open.add("response_time");
  if (given.integrations !== "none") open.add("integration_owner");
  if (given.monitoring !== "yes") open.add("monitoring");
  if (given.system === "store" && given.platform !== "supported") open.add("platform");
  if (given.system === "ai" && given.approval !== "person") open.add("human_approval");
  if (given.need === "unknown") open.add("one_off_repair").add("new_development");
  const unclear: CareReason[] = given.need === "unknown" ? ["need_unknown"] : [];

  const beyond = BEYOND_PLANS.filter((wish) => given.beyond?.includes(wish));
  if (beyond.length > 0) {
    if (beyond.includes("round_the_clock")) open.add("out_of_hours");
    open.add("scope");
    return result("none", { alternative: offer, reasons: beyond.map((wish): CareReason => `beyond_${wish}`) });
  }
  if (offer === null) {
    open.add("scope");
    const reason: CareReason = given.system === "store" ? "other_platform" : given.system === "unknown" ? "system_unknown" : "other_system";
    return result("none", { alternative: given.system === "store" ? "cloud" : null, reasons: [reason, ...unclear] });
  }
  if (offer === "ai_managed") {
    const level = levelFor(given);
    return result("ai_managed", {
      level,
      alternative: given.integrations === "some" ? "automation" : null,
      reasons: ["ai_plan", level ? `level_${level}` : "level_open", ...(given.integrations === "some" ? (["integrations_plan"] as const) : []), ...unclear],
    });
  }
  if (offer === "security") {
    // Somebody has to make the updates: when nobody is known to, the plan that includes them is named as well.
    const updated = given.caretaker === "own_team" || given.caretaker === "supplier";
    return result("care", { plan: "security", alternative: updated ? null : offerFor({ ...given, focus: undefined }), reasons: ["security_plan", "review_only", ...unclear] });
  }
  if (given.focus === "both") return result("care", { plan: offer, alternative: "security", reasons: [PLAN_REASON[offer], "review_too", ...unclear] });
  const integrations = given.integrations === "some" && offer !== "automation";
  const critical = given.critical === "yes" && (offer === "website" || offer === "commerce");
  return result("care", {
    plan: offer,
    alternative: integrations ? "automation" : critical ? "security" : null,
    reasons: [PLAN_REASON[offer], ...(integrations ? (["integrations_plan"] as const) : critical ? (["critical_review"] as const) : []), ...unclear],
  });
}

export const isAnswered = (draft: CareDraft): draft is CareAnswers => REQUIRED_QUESTIONS.every((key) => draft[key] !== undefined);
