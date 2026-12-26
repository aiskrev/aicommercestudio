import { toApiTeamSummary, TEAM_MODEL_VERSION, type TeamConfig, complexity, selectedAgents } from "@/core/generated/ai-team";
import { READINESS_MODEL_VERSION, scoreReadiness } from "@/core/generated/readiness";
import { ROI_BOUNDS, ROI_MODEL_VERSION, type RoiInputs, calculateScenarios, validateRoi } from "@/core/generated/roi";
import { type VariantInputs, breakEvenVolume, compareVariants } from "@/core/generated/roi-compare";
import { SOLUTION_MODEL_VERSION, compositionIssues, encodeSolution, isComplete, parseSolutionCode, proposedAgents } from "@/core/generated/solution";
import { toSolutionForm } from "@/features/solution/model";
import { toTeamForm } from "@/features/team/model";

import readiness from "../../../web/src/lib/readiness.vectors.json";
import compare from "../../../web/src/lib/roi-compare.vectors.json";
import roi from "../../../web/src/lib/roi.vectors.json";
import solution from "../../../web/src/lib/solution.vectors.json";
import team from "../../../web/src/lib/team.vectors.json";

/** The website and the API check the same files. */
test("ROI", () => {
  expect(roi.model_version).toBe(ROI_MODEL_VERSION);
  for (const { inputs, expected } of roi.vectors) {
    const results = calculateScenarios(inputs as RoiInputs);
    for (const [scenario, values] of Object.entries(expected)) {
      for (const [key, value] of Object.entries(values)) {
        const actual = results[scenario as "base"][key as "netMonthly"];
        if (value === null) expect(actual).toBeNull();
        else expect(actual).toBeCloseTo(value as number, 6);
      }
    }
  }
});
/** Every number of `expected`, to six places; null and words exactly. */
function same(actual: unknown, expected: unknown, path: string) {
  if (typeof expected === "number") expect({ path, close: Math.abs((actual as number) - expected) < 1e-6 }).toEqual({ path, close: true });
  else if (expected && typeof expected === "object") for (const [key, value] of Object.entries(expected)) same((actual as Record<string, unknown>)[key], value, `${path}.${key}`);
  else expect({ path, actual }).toEqual({ path, actual: expected });
}
test("ROI: break-even volume and comparison of two options", () => {
  expect(compare.model_version).toBe(ROI_MODEL_VERSION);
  expect(compare.break_even.length + compare.comparisons.length).toBeGreaterThan(5);
  for (const { name, inputs, expected } of compare.break_even) same(breakEvenVolume(inputs as RoiInputs), expected, name);
  for (const { name, shared, a, b, expected } of compare.comparisons) {
    const result = compareVariants(shared as never, a as VariantInputs, b as VariantInputs);
    const side = (key: "a" | "b") => {
      const { breakEvenVolume: volume, ...numbers } = expected[key];
      same(result[key].result, numbers, `${name}.${key}`);
      expect(result[key].breakEven.volume).toBe(volume);
    };
    side("a");
    side("b");
    same(result.difference, expected.difference, `${name}.difference`);
    expect(result.outcome).toBe(expected.outcome);
  }
});
test("ROI input: Bulgarian numbers and limits", () => {
  const draft = { volume: "1 000", minutes: "12,5", hourlyCost: "18", coverage: "70", timeReduction: "60", reviewMinutes: "0", exceptionRate: "0", implementationCost: "0", runCost: "0", maintenanceCost: "0", horizon: "12", realization: "100" };
  expect(validateRoi(draft).inputs).toMatchObject({ volume: 1000, minutes: 12.5 });
  expect(validateRoi({ ...draft, coverage: String(ROI_BOUNDS.coverage.max + 1) }).errors.coverage).toBe("range");
  expect(validateRoi({ ...draft, volume: "1.5" }).errors.volume).toBe("integer");
});
test("readiness", () => {
  expect(readiness.model_version).toBe(READINESS_MODEL_VERSION);
  for (const { answers, expected } of readiness.vectors) {
    const result = scoreReadiness(answers as never);
    if (!result.complete) throw new Error("incomplete");
    expect({ overall: result.overall, band: result.band, blockers: result.blockers }).toEqual({ overall: expected.overall, band: expected.band, blockers: expected.blockers });
    expect(Object.fromEntries(result.dimensions.map((d) => [d.dimension, d.score]))).toEqual(expected.dimensions);
  }
});
test("AI team, also after the form was stored and read again", () => {
  expect(team.model_version).toBe(TEAM_MODEL_VERSION);
  for (const { config, expected } of team.vectors) {
    const { lead_department, ...context } = config.context;
    const form = toTeamForm(JSON.parse(JSON.stringify({ ...config, context: { ...context, leadDepartment: lead_department } }))) as TeamConfig;
    expect(selectedAgents(form)).toEqual(expected.selected);
    expect(complexity(form)).toMatchObject({ band: expected.complexity.band, points: expected.complexity.points });
    expect(toApiTeamSummary(form)).toBeTruthy();
  }
});
test("solution, also after the form was stored and read again", () => {
  expect(solution.model_version).toBe(SOLUTION_MODEL_VERSION);
  for (const { code, expected } of solution.vectors) {
    const parsed = parseSolutionCode(code);
    expect(parsed !== null).toBe(expected.parsed);
    if (!parsed) continue;
    expect(compositionIssues(parsed)).toEqual(expected.issues);
    expect(isComplete(parsed)).toBe(expected.valid);
    if (!expected.valid) continue;
    const { config } = toSolutionForm(JSON.parse(JSON.stringify({ config: parsed })));
    expect(encodeSolution(config)).toBe(expected.code);
    expect(proposedAgents(config).map((a) => a.agent)).toEqual((expected.summary as { agents: string[] }).agents);
  }
});
