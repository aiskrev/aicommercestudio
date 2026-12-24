import { describe, expect, it } from "vitest";

import { ROI_MODEL_VERSION, type RoiInputs, type RoiScenario, calculateScenarios } from "@/lib/roi";

import vectors from "./roi.vectors.json";

/** Worked out separately from the documented formulas. The mobile app checks the same file, so both give the same numbers. */
describe("ROI vectors", () => {
  it("belong to the current model", () => expect(vectors.model_version).toBe(ROI_MODEL_VERSION));

  it.each(vectors.vectors.map((v) => [v.name, v] as const))("%s", (_, { inputs, expected }) => {
    const results = calculateScenarios(inputs as RoiInputs);
    for (const [scenario, values] of Object.entries(expected)) {
      for (const [key, value] of Object.entries(values)) {
        const actual = results[scenario as RoiScenario][key as "netMonthly"];
        if (typeof value !== "number") expect(actual, `${scenario}.${key}`).toBeNull();
        else expect(actual, `${scenario}.${key}`).toBeCloseTo(value, 6);
      }
    }
  });
});
