import type { SiteContent } from "@/core/content";
import { CHECKPOINTS, DEPLOYMENTS } from "@/core/generated/ai-team";
import { type LibraryKey, agentText, workflowText } from "@/core/generated/agent-library";
import { CAPABILITIES, type ComponentKey, EMPTY_SOLUTION, INTEGRATION_CATEGORIES, OBJECTIVES, SENSITIVITIES, SOLUTION_STEPS, SOLUTION_WORKFLOWS, type IntegrationCategory, type SolutionConfig, type SolutionWorkflow, WORKFLOW_DEFAULTS } from "@/core/generated/solution";

export interface SolutionForm { config: SolutionConfig; step: number }

const one = <T extends string>(list: readonly T[], value: unknown): T | undefined => ((list as readonly unknown[]).includes(value) ? (value as T) : undefined);

export function toSolutionForm(raw: unknown): SolutionForm {
  const value = (raw && typeof raw === "object" ? raw : {}) as Partial<SolutionForm>;
  const c = { ...EMPTY_SOLUTION, ...(value.config ?? {}) };
  return {
    step: Math.min(Math.max(0, Number(value.step) || 0), SOLUTION_STEPS.length - 1),
    config: {
      objective: one(OBJECTIVES, c.objective),
      workflow: one(SOLUTION_WORKFLOWS, c.workflow),
      capabilities: CAPABILITIES.filter((k) => c.capabilities?.includes(k)),
      integrations: INTEGRATION_CATEGORIES.filter((k) => c.integrations?.includes(k)),
      sensitivity: one(SENSITIVITIES, c.sensitivity),
      approval: one(CHECKPOINTS, c.approval),
      deployment: one(DEPLOYMENTS, c.deployment),
      residency: Boolean(c.residency),
      redaction: Boolean(c.redaction),
    },
  };
}

/** A new process brings its usual parts, like on the website; the user can change them. */
export function withWorkflow(config: SolutionConfig, workflow: NonNullable<SolutionConfig["workflow"]>): SolutionConfig {
  const defaults = WORKFLOW_DEFAULTS[workflow];
  return { ...config, workflow, capabilities: [...defaults.capabilities], integrations: [...defaults.integrations] };
}
export const texts = (c: SiteContent) => ({ teamTool: c.team, agentLibrary: c.library });

/** Name and responsibility of an architecture component, worded like on the website. */
export function componentText(c: SiteContent, key: ComponentKey): { title: string; text: string } {
  const [kind, value] = key.split(":") as [string, string];
  if (kind === "agent") {
    const agent = agentText(texts(c), value as LibraryKey);
    return { title: agent.name, text: agent.purpose };
  }
  if (kind === "action") return { title: c.library.categories[value as IntegrationCategory].title, text: c.solution.actionText };
  if (kind === "input" && (INTEGRATION_CATEGORIES as readonly string[]).includes(value)) return c.library.categories[value as IntegrationCategory];
  if (kind === "output") {
    const workflow = workflowText(texts(c), value as SolutionWorkflow);
    return { title: workflow.outcome, text: workflow.title };
  }
  return c.solution.components[key as keyof typeof c.solution.components];
}
