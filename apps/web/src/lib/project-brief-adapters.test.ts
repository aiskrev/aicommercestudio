import { describe, expect, it } from "vitest";

import { briefSummaryText } from "@/components/brief/ProjectBriefView";
import { LIBRARY_KEYS } from "@/lib/agent-library";
import type { AdvisorResponse, AdvisorValues } from "@/lib/advisor";
import { emptyAdvisorValues } from "@/lib/advisor";
import { complexity as teamComplexity, selectedAgents, type TeamConfig } from "@/lib/ai-team";
import type { AssessmentResultView } from "@/lib/assessment-api";
import { CRITERIA, type Level, MAX_PROCESSES, type Ratings, rankOpportunities } from "@/lib/finder";
import { type Brief, EMPTY_BRIEF, type FactInput, factText, toBriefPayload, toItem } from "@/lib/project-brief";
import {
  MAX_PRIORITIES,
  advisorFacts,
  agentFacts,
  comparisonFacts,
  engineFacts,
  enginePriorities,
  finderFacts,
  readinessFacts,
  roiFacts,
  solutionFacts,
  teamFacts,
} from "@/lib/project-brief-adapters";
import { type BriefSpec, ENGINE_ASSESSMENTS } from "@/lib/project-brief-spec";
import rawSpec from "@/lib/project-brief-spec.json";
import { READINESS_QUESTION_ORDER, type ReadinessResult, scoreReadiness } from "@/lib/readiness";
import { calculateRoi, type RoiInputs } from "@/lib/roi";
import { compareVariants } from "@/lib/roi-compare";
import compareVectors from "@/lib/roi-compare.vectors.json";
import roiVectors from "@/lib/roi.vectors.json";
import { EMPTY_SOLUTION, WORKFLOW_DEFAULTS, assessComplexity, normaliseSolution } from "@/lib/solution";
import type { TeamEstimate } from "@/lib/team-api";
import { TOOLS } from "@/lib/tools";
import assessmentResults from "@/test/assessment-results.json";

const spec = rawSpec as unknown as BriefSpec;
/** Written by a visitor (or by the advisor) somewhere in the tools; must never reach the brief. */
const PRIVATE = ["Фирма Тайна ООД", "Мария Петрова", "maria@example.com", "0888 123 456", "Обработка на фактури на Мария"];

const engineResults = assessmentResults as unknown as Record<string, AssessmentResultView>;
const engineTools = Object.keys(ENGINE_ASSESSMENTS) as (keyof typeof ENGINE_ASSESSMENTS)[];

const roiInputs = roiVectors.vectors[0].inputs as unknown as RoiInputs;

const advisorValues: AdvisorValues = {
  ...emptyAdvisorValues(),
  business_type: "online_store",
  monthly_volume: "100_500",
  team_size: "2_5",
  process_description: `${PRIVATE[1]} въвежда поръчки на ръка, ${PRIVATE[2]}`,
  other_tools: PRIVATE[0],
};
const advisorResponse = (mode: "demo" | "ai"): AdvisorResponse => ({
  assessment_id: "8f1c2a8e-4b8e-4f0e-9a51-0d2d3c4b5a69",
  reference: "8F1C2A8E",
  mode,
  provider: "test",
  model: "test",
  disclaimer: "",
  notices: [PRIVATE[2]],
  stored: true,
  expires_at: null,
  created_at: "2026-10-23T10:00:00Z",
  assessment: {
    problem_summary: PRIVATE[1],
    opportunities: [
      { title: PRIVATE[0], description: PRIVATE[1], approach: "integration", priority: "high" },
      { title: PRIVATE[0], description: PRIVATE[1], approach: "rules", priority: "low" },
      { title: PRIVATE[0], description: PRIVATE[1], approach: "integration", priority: "low" },
    ],
    proposed_workflow: [{ title: PRIVATE[0], description: PRIVATE[1], actor: "system", requires_human_approval: true }],
    integrations: [{ system: PRIVATE[0], purpose: PRIVATE[1], access: "read" }],
    human_approvals: [
      { decision: PRIVATE[0], reason: PRIVATE[1] },
      { decision: PRIVATE[0], reason: PRIVATE[1] },
    ],
    data_protection: [PRIVATE[2]],
    risks: [{ risk: PRIVATE[0], mitigation: PRIVATE[1] }],
    complexity: { level: "medium", rationale: PRIVATE[1] },
    phases: [{ name: PRIVATE[0], description: PRIVATE[1], deliverables: [PRIVATE[2]], indicative_duration: "" }],
    clarification_questions: [PRIVATE[0]],
    next_steps: [PRIVATE[1]],
  },
});

const ratings = (...levels: Level[]): Ratings => Object.fromEntries(CRITERIA.map((criterion, i) => [criterion, levels[i]]));
const ranked = rankOpportunities([
  { name: PRIVATE[4], area: "finance", ratings: ratings(4, 4, 3, 2, 2, 1, 2, 3, 2, 2) },
  { name: PRIVATE[0], area: "sales", ratings: ratings(1, 2, 1, 1, 1, 3, 4, 2, 3, 4) },
]);

const readiness = scoreReadiness(Object.fromEntries(READINESS_QUESTION_ORDER.map((id, i) => [id, (i % 3) as 0 | 1 | 2]))) as ReadinessResult;

const team = {
  context: { industry: "ecommerce", size: "s1_10", leadDepartment: "custom", challenge: undefined, volume: "v100_1k" },
  departments: ["support", "custom"],
  chosen: ["customer_support", "document_processing"],
  agents: {},
  deployment: "managed_cloud",
  operations: "shared",
  customName: PRIVATE[0],
} as TeamConfig;
const scenario = (total: number) => ({ one_time: { total }, monthly: { total: total / 10 } });
const estimate = { scenarios: { conservative: scenario(1000), expected: scenario(2000), higher: scenario(3000) } } as unknown as TeamEstimate;

const solution = normaliseSolution({ ...EMPTY_SOLUTION, objective: "reduce_handling_time", workflow: "document_intake", ...WORKFLOW_DEFAULTS.document_intake, sensitivity: "personal", approval: "before_external", deployment: "managed_cloud" });

const example = compareVectors.comparisons[0];
const comparison = compareVariants(example.shared as never, example.a as never, example.b as never);

const handovers: Record<string, FactInput> = {
  roi: roiFacts(roiInputs, calculateRoi(roiInputs)),
  roi_comparison: comparisonFacts(example.shared as never, { a: "rules", b: "ai_review" }, comparison),
  advisor: advisorFacts(advisorValues, advisorResponse("ai")),
  readiness: readinessFacts(readiness),
  team: teamFacts(selectedAgents(team), team, teamComplexity(team).band, estimate),
  finder: finderFacts(ranked[0], ranked.length),
  solution: solutionFacts(solution, assessComplexity(solution).band),
  agents: agentFacts("document_processing"),
  ...Object.fromEntries(engineTools.map((tool) => [tool, engineFacts(engineResults[ENGINE_ASSESSMENTS[tool]])])),
};

describe("what each tool hands over to the brief", () => {
  it("covers every tool of the site", () => {
    expect(Object.keys(handovers).filter((tool) => tool !== "roi_comparison").sort()).toEqual(TOOLS.map((tool) => tool.key).sort());
    expect(Object.keys(handovers).filter((tool) => !(tool in spec.tools))).toEqual([]);
  });

  it.each(Object.keys(handovers))("%s: passes only declared facts, and the contract accepts every one of them", (tool) => {
    const facts = handovers[tool];
    const given = Object.keys(facts).filter((key) => facts[key] !== undefined && !(Array.isArray(facts[key]) && (facts[key] as string[]).length === 0));
    expect(given.length).toBeGreaterThan(0);
    expect(Object.keys(facts).filter((key) => !(key in spec.tools[tool].facts))).toEqual([]);
    const item = toItem(spec, tool, facts)!;
    // A refused value would silently disappear from the enquiry.
    expect(Object.keys(item.facts).sort()).toEqual(given.sort());
    for (const [key, fact] of Object.entries(item.facts)) {
      expect(spec.tools[tool].facts[key].origins).toContain(fact.origin);
      for (const locale of ["bg", "en"] as const) expect(factText(spec.tools[tool].facts[key], fact.value, locale)).not.toBe("");
    }
  });

  it.each(Object.keys(handovers))("%s: copies as Bulgarian on the Bulgarian site and as English on the English one", (tool) => {
    const brief: Brief = { ...EMPTY_BRIEF, items: [toItem(spec, tool, handovers[tool])!] };
    const [bg, en] = [briefSummaryText(brief, spec, "bg"), briefSummaryText(brief, spec, "en")];
    expect(bg).toMatch(/[А-я]/);
    expect(en).not.toMatch(/[А-я]/);
    expect(en.split("\n")).toHaveLength(bg.split("\n").length);
  });

  it.each(Object.keys(handovers))("%s: lets no text written by a person through", (tool) => {
    const item = toItem(spec, tool, handovers[tool])!;
    const brief: Brief = { ...EMPTY_BRIEF, items: [item] };
    for (const text of [JSON.stringify(handovers[tool]), JSON.stringify(item), JSON.stringify(toBriefPayload(brief, spec, "bg"))]) {
      for (const secret of PRIVATE) expect(text).not.toContain(secret);
    }
    const strings = Object.values(item.facts).flatMap((fact) => (typeof fact.value === "string" ? [fact.value] : Array.isArray(fact.value) ? fact.value : []));
    expect(strings.filter((value) => !/^[a-z0-9_]+$/.test(value))).toEqual([]);
  });
});

describe("single tools", () => {
  it("advisor: marks what a demo answer suggests as an example, and counts instead of quoting", () => {
    const demo = toItem(spec, "advisor", advisorFacts(advisorValues, advisorResponse("demo")))!.facts;
    expect(demo.approaches).toEqual({ value: ["integration", "rules"], origin: "demo" });
    expect(demo.complexity).toEqual({ value: "medium", origin: "demo" });
    expect(demo.approval_points).toEqual({ value: 2, origin: "demo" });
    expect(demo.business_type).toEqual({ value: "online_store", origin: "entered" });
    expect(toItem(spec, "advisor", handovers.advisor)!.facts.complexity.origin).toBe("calculated");
    expect(Object.keys(demo)).not.toContain("team_size");
  });

  it("readiness: hands over the level, not the answers", () => {
    const facts = toItem(spec, "readiness", handovers.readiness)!.facts;
    expect(facts.overall.value).toBe(readiness.overall);
    expect(facts.band.value).toBe(readiness.band);
    const codes = JSON.stringify(facts);
    for (const question of READINESS_QUESTION_ORDER) expect(codes).not.toContain(`"${question}"`);
  });

  it("team: sends the expected amounts as an estimate, and none before the plan is loaded", () => {
    const facts = toItem(spec, "team", handovers.team)!.facts;
    expect(facts.agents.value).toEqual(selectedAgents(team));
    expect(facts.one_time_expected).toEqual({ value: 2000, origin: "estimate" });
    expect(facts.monthly_expected).toEqual({ value: 200, origin: "estimate" });
    const early = toItem(spec, "team", teamFacts(selectedAgents(team), team, "low", null))!.facts;
    expect(Object.keys(early)).not.toContain("one_time_expected");
    expect(Object.keys(early)).not.toContain("monthly_expected");
  });

  it("finder: the area and the pattern of the chosen process without its ratings", () => {
    const facts = toItem(spec, "finder", finderFacts(ranked[1], MAX_PROCESSES))!.facts;
    expect(facts.area.value).toBe(ranked[1].area);
    expect(facts.suitability.value).toBe(ranked[1].suitability);
    expect(facts.processes.value).toBe(MAX_PROCESSES);
    for (const criterion of CRITERIA) expect(Object.keys(facts)).not.toContain(criterion);
  });

  it("solution: the design as closed choices", () => {
    const facts = toItem(spec, "solution", handovers.solution)!.facts;
    expect(facts.workflow.value).toBe("document_intake");
    expect(facts.capabilities.value).toEqual(solution.capabilities);
    expect(Object.keys(facts).sort()).toEqual(["capabilities", "complexity", "integrations", "objective", "sensitivity", "workflow"]);
  });

  it("agents: every agent of the library can be chosen, and all of them fit", () => {
    for (const key of LIBRARY_KEYS) expect(toItem(spec, "agents", agentFacts(key))!.facts.agents.value).toEqual([key]);
    expect(toItem(spec, "agents", { agents: [...LIBRARY_KEYS] })!.facts.agents.value).toHaveLength(LIBRARY_KEYS.length);
  });

  it.each(engineTools)("%s: at most five priorities, risks first, and each can be left out", (tool) => {
    const result = engineResults[ENGINE_ASSESSMENTS[tool]];
    const priorities = enginePriorities(result);
    expect(priorities).toHaveLength(MAX_PRIORITIES);
    expect(priorities[0].kind).toBe("risk");
    expect(priorities.map((finding) => finding.kind)).not.toContain("context");
    expect(priorities.map((finding) => finding.kind)).not.toContain("pattern");
    const all = toItem(spec, tool, engineFacts(result))!.facts;
    expect(all.overall.value).toBe(result.overall);
    expect(all.band.value).toBe(result.band.key);
    expect(all.priorities.value).toEqual(priorities.map((finding) => finding.key));
    const fewer = toItem(spec, tool, engineFacts(result, [priorities[0].key]))!.facts;
    expect(fewer.priorities.value).toEqual(priorities.slice(1).map((finding) => finding.key));
    // Leaving out everything keeps the score and drops the list.
    expect(Object.keys(toItem(spec, tool, engineFacts(result, priorities.map((finding) => finding.key)))!.facts)).toEqual(["overall", "band"]);
    // Neither the reasons behind a finding nor the answers.
    for (const input of result.inputs) expect(JSON.stringify(all)).not.toContain(input.question);
  });

  it("comparison: the outcome of both options, with no payback when there is none", () => {
    const facts = toItem(spec, "roi_comparison", handovers.roi_comparison)!.facts;
    expect(facts.a_kind.value).toBe("rules");
    expect(facts.b_kind.value).toBe("ai_review");
    expect(facts.a_net_horizon.value).toBeCloseTo(comparison.a.result.netHorizon, 1);
    const never = compareVectors.comparisons.map((c) => compareVariants(c.shared as never, c.a as never, c.b as never)).find((c) => c.b.breakEven.volume === null)!;
    const unpaid = toItem(spec, "roi_comparison", comparisonFacts(example.shared as never, {}, never))!.facts;
    expect(unpaid.b_break_even_tasks).toEqual({ value: null, origin: "calculated" });
    expect(factText(spec.tools.roi_comparison.facts.b_break_even_tasks, null, "bg")).not.toBe("");
    expect(Object.keys(unpaid)).not.toContain("a_kind");
  });
});
