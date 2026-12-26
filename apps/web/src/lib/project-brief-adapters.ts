import type { AdvisorResponse, AdvisorValues } from "@/lib/advisor";
import type { AgentKey, Complexity, TeamConfig } from "@/lib/ai-team";
import type { LibraryKey } from "@/lib/agent-library";
import type { AssessmentResultView, Finding, FindingKind } from "@/lib/assessment-api";
import type { Opportunity } from "@/lib/finder";
import type { FactInput } from "@/lib/project-brief";
import type { ReadinessResult } from "@/lib/readiness";
import type { RoiField, RoiInputs, RoiResult } from "@/lib/roi";
import type { RoiComparison, SharedInputs, VariantKind } from "@/lib/roi-compare";
import type { SolutionConfig } from "@/lib/solution";
import type { TeamEstimate } from "@/lib/team-api";

/**
 * What each tool may hand over to the project brief. An adapter names every value on purpose: process descriptions,
 * names, free text and full answer sets never pass through here.
 */
export function roiFacts(inputs: RoiInputs, result: RoiResult, fromEstimate: readonly RoiField[] = []): FactInput {
  const cost = (field: "implementationCost" | "runCost" | "maintenanceCost") =>
    fromEstimate.includes(field) ? { value: inputs[field], origin: "estimate" as const } : inputs[field];
  return {
    volume: inputs.volume,
    minutes: inputs.minutes,
    hourly_cost: inputs.hourlyCost,
    coverage: inputs.coverage,
    time_reduction: inputs.timeReduction,
    review_minutes: inputs.reviewMinutes,
    exception_rate: inputs.exceptionRate,
    implementation_cost: cost("implementationCost"),
    run_cost: cost("runCost"),
    maintenance_cost: cost("maintenanceCost"),
    horizon: inputs.horizon,
    realization: inputs.realization,
    hours_released: result.hoursReleased,
    realized_savings: result.realizedSavings,
    net_monthly: result.netMonthly,
    payback_months: result.paybackMonths,
    net_horizon: result.netHorizon,
  };
}

/** The outcome of both options on the shared basis; their detailed assumptions stay in the calculator. */
export function comparisonFacts(shared: SharedInputs, kinds: { a?: VariantKind; b?: VariantKind }, comparison: RoiComparison): FactInput {
  const side = (key: "a" | "b"): FactInput => ({
    [`${key}_kind`]: kinds[key],
    [`${key}_hours_released`]: comparison[key].result.hoursReleased,
    [`${key}_payback_months`]: comparison[key].result.paybackMonths,
    [`${key}_break_even_tasks`]: comparison[key].breakEven.volume,
    [`${key}_net_horizon`]: comparison[key].result.netHorizon,
  });
  return { volume: shared.volume, horizon: shared.horizon, ...side("a"), ...side("b") };
}

/** The process description, the listed systems and everything written by the advisor stay out. */
export function advisorFacts(values: Pick<AdvisorValues, "business_type" | "monthly_volume">, result: Pick<AdvisorResponse, "mode" | "assessment">): FactInput {
  const origin = result.mode === "demo" ? ("demo" as const) : ("calculated" as const);
  const { opportunities, complexity, human_approvals } = result.assessment;
  return {
    business_type: values.business_type || undefined,
    monthly_volume: values.monthly_volume || undefined,
    complexity: { value: complexity.level, origin },
    approaches: { value: [...new Set(opportunities.map((o) => o.approach))], origin },
    approval_points: { value: human_approvals.length, origin },
  };
}

/** The single answers and the scores per area stay out. */
export function readinessFacts(result: Pick<ReadinessResult, "overall" | "band" | "blockers" | "actions">): FactInput {
  return { overall: result.overall, band: result.band, blockers: [...result.blockers], actions: [...result.actions] };
}

/** The company profile, the departments (one may have a typed name) and the settings of each agent stay out. */
export function teamFacts(agents: readonly AgentKey[], config: Pick<TeamConfig, "deployment" | "operations">, complexity: Complexity, estimate?: Pick<TeamEstimate, "scenarios"> | null): FactInput {
  return {
    agents: [...agents],
    complexity,
    deployment: config.deployment,
    operations: config.operations,
    one_time_expected: estimate?.scenarios.expected.one_time.total,
    monthly_expected: estimate?.scenarios.expected.monthly.total,
  };
}

/** One process, without its name and without the ratings. */
export function finderFacts(process: Pick<Opportunity, "area" | "suitability" | "category" | "pattern" | "risk" | "blockers">, processes: number): FactInput {
  return {
    area: process.area,
    suitability: process.suitability,
    category: process.category,
    pattern: process.pattern,
    risk: process.risk,
    blockers: [...process.blockers],
    processes,
  };
}

export function solutionFacts(config: SolutionConfig, complexity: Complexity): FactInput {
  return {
    objective: config.objective,
    workflow: config.workflow,
    capabilities: [...config.capabilities],
    integrations: [...config.integrations],
    sensitivity: config.sensitivity,
    complexity,
  };
}

/** Used with `merge`: each chosen agent joins the ones already in the brief. */
export const agentFacts = (agent: LibraryKey): FactInput => ({ agents: [agent] });

export const MAX_PRIORITIES = 5;
const PRIORITY_KINDS: readonly FindingKind[] = ["risk", "quick_win", "recommendation"];

/** The first findings that call for action, in the order of the result page. */
export function enginePriorities(result: Pick<AssessmentResultView, "recommendations">): Finding[] {
  return PRIORITY_KINDS.flatMap((kind) => result.recommendations.filter((finding) => finding.kind === kind)).slice(0, MAX_PRIORITIES);
}

/** Overall score, level and the priorities the visitor kept. Answers, metrics and the reasons behind a finding stay out. */
export function engineFacts(result: Pick<AssessmentResultView, "overall" | "band" | "recommendations">, leftOut: readonly string[] = []): FactInput {
  return {
    overall: result.overall,
    band: result.band.key,
    priorities: enginePriorities(result).map((finding) => finding.key).filter((key) => !leftOut.includes(key)),
  };
}
