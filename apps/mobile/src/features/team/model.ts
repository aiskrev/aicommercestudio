import { AGENT_KEYS, CHALLENGES, COMPANY_SIZES, DEPARTMENTS, DEPLOYMENTS, INDUSTRIES, OPERATIONS, TEAM_MODEL_VERSION, TEAM_SCHEMA_VERSION, type TeamConfig, VOLUMES, normaliseAgentConfig, toApiConfig, toApiTeamSummary } from "@/core/generated/ai-team";
import type { Locale } from "@/core/content";
import { type Http, request } from "@/data/http";
import type { TeamCosts } from "@/features/roi/model";

/** `monthlyTotal` also counts the time of the people who check the work, which the ROI calculator asks for separately. */
export type TeamEstimate = TeamCosts & { version: string; monthlyTotal?: number };
export type TeamForm = TeamConfig & { costs?: TeamEstimate };
export const TEAM_STEPS = ["context", "departments", "agents", "data", "approval"] as const;

const one = <T extends string>(list: readonly T[], value: unknown): T | undefined => ((list as readonly unknown[]).includes(value) ? (value as T) : undefined);

export function toTeamForm(raw: unknown): TeamForm {
  const value = (raw && typeof raw === "object" ? raw : {}) as Partial<TeamForm>;
  const c = value.context ?? {};
  const agents: TeamConfig["agents"] = {};
  for (const key of AGENT_KEYS) {
    const config = value.agents?.[key];
    if (config && one(VOLUMES, config.volume)) agents[key] = normaliseAgentConfig(key, { ...config, integrations: config.integrations ?? [] });
  }
  return {
    context: { industry: one(INDUSTRIES, c.industry), size: one(COMPANY_SIZES, c.size), leadDepartment: one(DEPARTMENTS, c.leadDepartment), challenge: one(CHALLENGES, c.challenge), volume: one(VOLUMES, c.volume) },
    departments: DEPARTMENTS.filter((d) => value.departments?.includes(d)),
    chosen: AGENT_KEYS.filter((a) => value.chosen?.includes(a)),
    agents,
    deployment: one(DEPLOYMENTS, value.deployment),
    operations: one(OPERATIONS, value.operations),
    costs: value.costs,
  };
}

export const teamSummary = (config: TeamConfig) => toApiTeamSummary(config);

export type CostResult = { ok: true; costs: TeamEstimate } | { ok: false; reason: "offline" | "stale" | "error" };

/** Sends enumerated options only (the same request the website makes); nothing is stored on the server. */
export async function fetchTeamCosts(http: Http, config: TeamConfig, locale: Locale): Promise<CostResult> {
  const response = await request(http, "POST", "/api/public/team/estimate", locale, { schema_version: TEAM_SCHEMA_VERSION, model_version: TEAM_MODEL_VERSION, locale, config: toApiConfig(config) });
  if (response.kind !== "response") return { ok: false, reason: "offline" };
  if (response.status === 422) return { ok: false, reason: "stale" };
  if (response.status !== 200) return { ok: false, reason: "error" };
  const estimate = (response.body as { estimate?: { assumptions_version?: string; scenarios?: { expected?: { one_time?: { total?: unknown }; monthly?: Record<string, unknown> } } } } | null)?.estimate;
  const expected = estimate?.scenarios?.expected;
  const numbers = [expected?.one_time?.total, expected?.monthly?.infrastructure, expected?.monthly?.model_usage, expected?.monthly?.monitoring];
  if (!numbers.every((n): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0)) return { ok: false, reason: "error" };
  const [total, infrastructure, model, monitoring] = numbers as number[];
  const monthlyTotal = expected?.monthly?.total;
  return {
    ok: true,
    costs: {
      implementationCost: total, runCost: infrastructure + model, maintenanceCost: monitoring, version: String(estimate?.assumptions_version ?? ""),
      ...(typeof monthlyTotal === "number" && Number.isFinite(monthlyTotal) && monthlyTotal >= 0 ? { monthlyTotal } : {}),
    },
  };
}
