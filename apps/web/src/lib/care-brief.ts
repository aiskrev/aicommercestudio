import type { CareResult } from "@/lib/care-guide";
import type { FactInput } from "@/lib/project-brief";

/** What the care guide hands over to the enquiry: the result and its open points, not the single answers. */
export function careFacts(result: CareResult): FactInput {
  return {
    outcome: result.outcome,
    plan: result.outcome === "care" ? result.plan! : result.outcome === "ai_managed" ? "ai_managed" : result.outcome === "none" ? "none" : undefined,
    level: result.level ?? undefined,
    alternative: result.alternative ?? undefined,
    open_points: result.openPoints,
  };
}
