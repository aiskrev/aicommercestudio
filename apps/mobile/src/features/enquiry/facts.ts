import { complexity, isComplete as isTeamComplete, selectedAgents } from "@/core/generated/ai-team";
import { rankOpportunities } from "@/core/generated/finder";
import { type Brief, type BriefItem, type FactInput, toItem, withItem } from "@/core/generated/project-brief";
import { roiFacts } from "@/core/generated/project-brief-adapters";
import { type ReadinessAnswers, scoreReadiness } from "@/core/generated/readiness";
import { assessComplexity, isComplete as isSolutionComplete, normaliseSolution } from "@/core/generated/solution";
import { briefSpec } from "@/features/enquiry/brief";
import { finderComplete, toFinderForm } from "@/features/finder/model";
import { ROI_FIELDS, calculate, toRoiForm } from "@/features/roi/model";
import { toSolutionForm } from "@/features/solution/model";
import { toTeamForm } from "@/features/team/model";

export type EnquiryTool = "roi" | "finder" | "team" | "readiness" | "solution";

/**
 * What each tool may hand over, read from its form; null while the form has no result. Every value is named on purpose:
 * process names, the ROI description, all answers and the company context stay in the project.
 */
const FACTS: Record<EnquiryTool, (draft: unknown) => FactInput | null> = {
  roi(draft) {
    const form = toRoiForm(draft);
    const { inputs, results } = calculate(form);
    return inputs && results ? roiFacts(inputs, results.base, ROI_FIELDS.filter((field) => form.origin[field] === "team")) : null;
  },
  /** The first process of the ranking; the others and all names are left out. */
  finder(draft) {
    const form = toFinderForm(draft);
    if (!finderComplete(form)) return null;
    const [{ area, suitability, category, pattern, risk, blockers }] = rankOpportunities(form.processes);
    return { area, suitability, category, pattern, risk, blockers, processes: form.processes.length };
  },
  team(draft) {
    const form = toTeamForm(draft);
    if (!isTeamComplete(form)) return null;
    return {
      agents: selectedAgents(form),
      complexity: complexity(form).band,
      deployment: form.deployment,
      operations: form.operations,
      one_time_expected: form.costs?.implementationCost,
      monthly_expected: form.costs?.monthlyTotal,
    };
  },
  readiness(draft) {
    const result = scoreReadiness((draft as { answers?: ReadinessAnswers } | null | undefined)?.answers ?? {});
    return result.complete ? { overall: result.overall, band: result.band, blockers: result.blockers, actions: result.actions } : null;
  },
  solution(draft) {
    const config = normaliseSolution(toSolutionForm(draft).config);
    if (!isSolutionComplete(config)) return null;
    return {
      objective: config.objective,
      workflow: config.workflow,
      capabilities: config.capabilities,
      integrations: config.integrations,
      sensitivity: config.sensitivity,
      complexity: assessComplexity(config).band,
    };
  },
};

export const isEnquiryTool = (tool: string): tool is EnquiryTool => Object.hasOwn(FACTS, tool);

/** The result a tool shows now, in the form of the contract. */
export function currentItem(tool: EnquiryTool, draft: unknown): BriefItem | null {
  const facts = FACTS[tool](draft);
  return facts && toItem(briefSpec, tool, facts);
}

const chosenAgents = (brief: Brief): string[] => {
  const value = brief.items.find((item) => item.tool === "agents")?.facts.agents?.value;
  return Array.isArray(value) ? value : [];
};
/** The library adds one agent at a time to those already chosen. */
export function withAgent(brief: Brief, agent: string): Brief {
  const item = toItem(briefSpec, "agents", { agents: [...new Set([...chosenAgents(brief), agent])] });
  return item ? withItem(brief, item) : brief;
}
