/**
 * The quick choice of the homepage ("What do you want to achieve?"): one goal gives the best next action and one
 * alternative. Pure and free of content, so the browser can use it; titles and addresses are built on the server
 * (lib/goal-links.ts).
 */
export const GOAL_KEYS = ["new_site", "more_orders", "stop_manual_transfer", "connect_systems", "reliability", "support"] as const;
export type GoalKey = (typeof GOAL_KEYS)[number];

export const GOAL_TARGETS = [
  "websites",
  "configurator",
  "packages",
  "analytics",
  "seo",
  "roi",
  "finder",
  "automation",
  "integrations",
  "data_integration",
  "patterns",
  "security",
  "observability",
  "care_plans",
  "maintenance",
] as const;
export type GoalTarget = (typeof GOAL_TARGETS)[number];

export interface GoalAnswer {
  best: GoalTarget;
  alternative: GoalTarget;
}

/** In order of preference. The last one of every list is a page that no switch can turn off. */
const PREFERENCES: Record<GoalKey, { best: readonly GoalTarget[]; alternative: readonly GoalTarget[] }> = {
  new_site: { best: ["websites"], alternative: ["configurator", "packages"] },
  more_orders: { best: ["analytics"], alternative: ["seo"] },
  stop_manual_transfer: { best: ["roi", "finder", "automation"], alternative: ["automation", "patterns"] },
  connect_systems: { best: ["integrations"], alternative: ["data_integration", "patterns"] },
  reliability: { best: ["security"], alternative: ["observability", "care_plans"] },
  support: { best: ["care_plans"], alternative: ["maintenance"] },
};

export function goalAnswer(goal: GoalKey, isAvailable: (target: GoalTarget) => boolean): GoalAnswer {
  const { best: bests, alternative: alternatives } = PREFERENCES[goal];
  const best = bests.find(isAvailable) ?? bests[bests.length - 1];
  const alternative = alternatives.find((target) => target !== best && isAvailable(target)) ?? alternatives[alternatives.length - 1];
  return { best, alternative };
}
