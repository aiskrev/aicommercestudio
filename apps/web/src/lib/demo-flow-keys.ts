import manifest from "@/lib/demo-flows.json";

/** The demonstrations with branches: keys and stages come from the API (`app/demos/flows.py`, the same file in both). */
export const DEMO_FLOW_KEYS = ["quote_request", "order_stock", "document_intake"] as const;
export type DemoFlowKey = (typeof DEMO_FLOW_KEYS)[number];
export const isDemoFlowKey = (value: string): value is DemoFlowKey => (DEMO_FLOW_KEYS as readonly string[]).includes(value);

export type FlowCase = "normal" | "missing" | "person";
export type FlowDecision = "provide" | "take_over" | "approve" | "refuse" | "retry";
export type FlowActor = "system" | "rule" | "model" | "person";
export type FlowStageKey = "received" | "rules" | "clarify" | "model" | "result_rules" | "approval" | "action";

export const FLOW_CASES = manifest.cases as FlowCase[];
export const FLOW_STAGES = manifest.stages as { key: FlowStageKey; actor: FlowActor }[];

/** What the visitor would want from such a process in their own company. The only thing besides the scenario that may
 *  travel to an enquiry (lib/demo-brief.ts). */
export const DEMO_NEEDS = ["less_retyping", "missing_data", "approval", "exceptions", "connected_systems"] as const;
export type DemoNeed = (typeof DEMO_NEEDS)[number];
