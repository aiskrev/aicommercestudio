import type { DemoFlowKey, DemoNeed } from "@/lib/demo-flow-keys";
import type { FactInput } from "@/lib/project-brief";

/**
 * What a demonstration may hand over to the project brief: which one was seen and what the visitor needs. The invented
 * records, numbers and decisions of the demonstration never pass through here.
 */
export function demoFacts(scenario: DemoFlowKey, need: DemoNeed | null): FactInput {
  return need ? { scenario, need } : { scenario };
}
