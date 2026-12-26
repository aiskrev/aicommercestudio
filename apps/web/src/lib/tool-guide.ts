import type { ToolKey } from "@/lib/tools";

/**
 * "Which tool should I start with?": up to three answers, each of them optional, lead to one tool and at most two
 * alternatives (docs/TOOLS_PLATFORM.md). Fixed rules, no scores: the same answers always give the same tool.
 */
export const GUIDE_GOALS = ["manual_work", "start_ai", "control_ai", "shop", "connect", "reliability", "releases", "cloud"] as const;
export const GUIDE_KNOWN = ["nothing", "process", "numbers", "system"] as const;
export const GUIDE_RESULTS = ["direction", "money", "plan", "check"] as const;
export type GuideGoal = (typeof GUIDE_GOALS)[number];
export type GuideKnown = (typeof GUIDE_KNOWN)[number];
export type GuideResult = (typeof GUIDE_RESULTS)[number];

/** A missing answer is a skipped question. */
export interface GuideAnswers {
  goal?: GuideGoal;
  known?: GuideKnown;
  result?: GuideResult;
}

export interface Recommendation {
  primary: ToolKey;
  /** At most two, most relevant first. */
  alternatives: ToolKey[];
  /** The recommended tool gives the kind of result that was asked for (true when that question was skipped). */
  givesResult: boolean;
  /** None of the tools for this goal is available, so this is the general way to start. */
  general: boolean;
}

export const MAX_ALTERNATIVES = 2;

/** What the result page of each tool contains (content/{bg,en}/tools.ts). */
export const TOOL_RESULTS: Record<ToolKey, readonly GuideResult[]> = {
  advisor: ["direction", "plan"],
  readiness: ["direction", "plan", "check"],
  team: ["money", "plan"],
  roi: ["money"],
  finder: ["direction"],
  solution: ["plan"],
  agents: [],
  cloud_maturity: ["direction", "plan", "check"],
  devops_maturity: ["direction", "plan", "check"],
  observability: ["direction", "plan", "check"],
  ecommerce_architecture: ["direction", "plan", "check"],
  data_integration: ["direction", "plan", "check"],
  ai_governance: ["direction", "plan", "check"],
  ai_ops_readiness: ["direction", "plan", "check"],
  finops: ["direction", "plan", "check"],
};

interface Rule {
  known?: readonly GuideKnown[];
  /** `null` matches a skipped question. */
  result?: readonly (GuideResult | null)[];
  tools: readonly ToolKey[];
}

/** The first matching rule wins; the last one of every goal has no conditions. */
const RULES: Record<GuideGoal | "none", readonly Rule[]> = {
  manual_work: [
    { result: ["money"], known: ["nothing"], tools: ["finder", "roi", "advisor"] },
    { result: ["money"], tools: ["roi", "finder", "advisor"] },
    { result: ["plan"], tools: ["advisor", "solution", "finder"] },
    { result: ["check"], tools: ["finder", "advisor", "readiness"] },
    { known: ["numbers"], result: [null], tools: ["roi", "finder", "advisor"] },
    { known: ["process", "system"], tools: ["advisor", "finder", "roi"] },
    { tools: ["finder", "advisor", "roi"] },
  ],
  start_ai: [
    { result: ["money"], known: ["process", "numbers"], tools: ["roi", "team", "finder"] },
    { result: ["money"], tools: ["team", "roi", "finder"] },
    { result: ["plan"], known: ["system"], tools: ["solution", "team", "data_integration"] },
    { result: ["plan"], tools: ["team", "solution", "agents"] },
    { result: ["check"], tools: ["readiness", "data_integration", "ai_governance"] },
    { known: ["process"], result: ["direction"], tools: ["advisor", "agents", "finder"] },
    { known: ["process"], tools: ["agents", "advisor", "team"] },
    { known: ["numbers"], tools: ["finder", "roi", "readiness"] },
    { tools: ["readiness", "agents", "finder"] },
  ],
  control_ai: [
    { result: ["money"], tools: ["finops", "ai_ops_readiness", "ai_governance"] },
    { result: ["plan"], tools: ["ai_ops_readiness", "ai_governance", "finops"] },
    { tools: ["ai_governance", "ai_ops_readiness", "finops"] },
  ],
  shop: [
    { result: ["money"], known: ["process", "numbers"], tools: ["roi", "ecommerce_architecture", "finder"] },
    { result: ["money"], tools: ["ecommerce_architecture", "roi", "finder"] },
    { tools: ["ecommerce_architecture", "finder", "data_integration"] },
  ],
  connect: [
    { result: ["money"], known: ["numbers"], tools: ["roi", "data_integration", "finder"] },
    { result: ["money"], tools: ["data_integration", "roi", "finder"] },
    { result: ["plan"], known: ["process"], tools: ["solution", "data_integration", "advisor"] },
    { result: ["plan"], tools: ["data_integration", "solution", "advisor"] },
    { tools: ["data_integration", "advisor", "solution"] },
  ],
  reliability: [{ tools: ["observability", "devops_maturity", "cloud_maturity"] }],
  releases: [{ tools: ["devops_maturity", "observability", "cloud_maturity"] }],
  cloud: [
    { result: ["money"], tools: ["finops", "cloud_maturity", "devops_maturity"] },
    { tools: ["cloud_maturity", "finops", "devops_maturity"] },
  ],
  none: [
    { result: ["money"], known: ["nothing"], tools: ["finder", "roi", "finops"] },
    { result: ["money"], tools: ["roi", "finder", "finops"] },
    { result: ["plan"], tools: ["advisor", "solution", "team"] },
    { result: ["check"], tools: ["readiness", "data_integration", "cloud_maturity"] },
    { known: ["process"], tools: ["advisor", "finder", "roi"] },
    { known: ["numbers"], result: [null], tools: ["roi", "finder", "advisor"] },
    { known: ["system"], tools: ["readiness", "data_integration", "observability"] },
    { tools: ["finder", "readiness", "advisor"] },
  ],
};

/** Order for the case in which every tool of the chosen goal is switched off. */
const GENERAL_ORDER = Object.keys(TOOL_RESULTS) as ToolKey[];

const matches = (rule: Rule, { known, result }: GuideAnswers) =>
  (!rule.known || (known !== undefined && rule.known.includes(known))) && (!rule.result || rule.result.includes(result ?? null));

/** One tool and at most two alternatives, only from the available ones; `null` when nothing is available. */
export function recommendTool(answers: GuideAnswers, available: Iterable<ToolKey>): Recommendation | null {
  const open = new Set(available);
  const rules = RULES[answers.goal ?? "none"];
  const suited = [...rules.find((rule) => matches(rule, answers))!.tools, ...rules.at(-1)!.tools];
  const pick = (keys: readonly ToolKey[]) => [...new Set(keys)].filter((key) => open.has(key)).slice(0, 1 + MAX_ALTERNATIVES);
  const own = pick(suited);
  const [primary, ...alternatives] = own.length > 0 ? own : pick([...RULES.none.at(-1)!.tools, ...GENERAL_ORDER]);
  if (!primary) return null;
  return {
    primary,
    alternatives,
    givesResult: answers.result === undefined || TOOL_RESULTS[primary].includes(answers.result),
    general: own.length === 0,
  };
}

/** Number of different tools: a tool that is shown on more than one card counts once. */
export const countTools = (keys: Iterable<string>): number => new Set(keys).size;
