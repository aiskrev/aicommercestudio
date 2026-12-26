import { describe, expect, it } from "vitest";

import { ROI_BOUNDS, ROI_FIELDS, ROI_MODEL_VERSION, type RoiInputs, calculateRoi, validateRoi } from "@/lib/roi";
import { type BreakEven, DIFFERENCE_KEYS, SHARED_FIELDS, type SharedInputs, VARIANT_FIELDS, type VariantInputs, breakEvenVolume, compareVariants, paysBack } from "@/lib/roi-compare";

import vectors from "./roi-compare.vectors.json";

const close = (actual: number | null, expected: number | null, label: string) => (expected === null ? expect(actual, label).toBeNull() : expect(actual, label).toBeCloseTo(expected, 6));
const example = vectors.break_even[0].inputs as RoiInputs;

/** Worked out separately with exact fractions and a search over the volumes. The mobile app checks the same file. */
describe("break-even vectors", () => {
  it("belong to the current model", () => expect(vectors.model_version).toBe(ROI_MODEL_VERSION));

  it.each(vectors.break_even.map((v) => [v.name, v] as const))("%s", (_, { inputs, expected }) => {
    const found = breakEvenVolume(inputs as RoiInputs);
    expect({ volume: found.volume, reason: found.reason }).toEqual({ volume: expected.volume, reason: expected.reason });
    close(found.netAtVolume, expected.netAtVolume, "netAtVolume");
    close(found.netBelowVolume, expected.netBelowVolume, "netBelowVolume");
  });
});

describe("break-even volume", () => {
  it("matches the accepted example: 1000 one-time, 300 saved, 100 running", () => {
    const result = calculateRoi(example);
    expect(result.realizedSavings).toBeCloseTo(300, 9);
    expect(result.netMonthly).toBeCloseTo(200, 9);
    expect(result.paybackMonths).toBeCloseTo(5, 9);
    expect(result.net12).toBeCloseTo(1400, 9);
  });

  it("is the smallest volume over many inputs: it pays back and one task fewer does not", () => {
    // Repeatable pseudo-random inputs over the whole allowed range.
    let seed = 20261225;
    const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    const reasons = new Set<BreakEven["reason"]>();
    for (let i = 0; i < 4000; i += 1) {
      const inputs = Object.fromEntries(
        ROI_FIELDS.map((field) => {
          const { min, max, integer } = ROI_BOUNDS[field];
          const share = next() < 0.12 ? 0 : field === "implementationCost" || field === "runCost" || field === "maintenanceCost" ? next() ** 8 : field === "reviewMinutes" ? next() ** 6 : next();
          const value = min + share * (max - min);
          return [field, integer ? Math.round(value) : Math.round(value * 100) / 100 || min];
        }),
      ) as RoiInputs;
      const { volume, reason, netAtVolume, netBelowVolume } = breakEvenVolume(inputs);
      reasons.add(reason);
      if (volume === null) {
        expect(reason).not.toBeNull();
        expect(paysBack({ ...inputs, volume: ROI_BOUNDS.volume.max })).toBe(false);
        continue;
      }
      expect(Number.isInteger(volume) && volume >= 1 && volume <= ROI_BOUNDS.volume.max).toBe(true);
      expect(paysBack({ ...inputs, volume })).toBe(true);
      expect(paysBack({ ...inputs, volume: volume - 1 })).toBe(false);
      expect(netAtVolume!).toBeGreaterThan(netBelowVolume!);
    }
    expect([...reasons].sort()).toEqual(["above_limit", "no_coverage", "no_realization", "no_time_saved", null].sort());
  });

  it("does not depend on the entered volume and falls with a longer period", () => {
    expect(breakEvenVolume({ ...example, volume: 1 })).toEqual(breakEvenVolume({ ...example, volume: 900_000 }));
    const byHorizon = [1, 6, 12, 24, 60].map((horizon) => breakEvenVolume({ ...example, horizon }).volume!);
    expect(byHorizon).toEqual([...byHorizon].sort((x, y) => y - x));
    expect(new Set(byHorizon).size).toBe(byHorizon.length);
  });

  it("agrees with the payback period of the calculator", () => {
    for (let volume = 1; volume <= 200; volume += 1) {
      const { paybackMonths } = calculateRoi({ ...example, volume });
      expect(paysBack({ ...example, volume }), String(volume)).toBe(paybackMonths !== null && paybackMonths <= example.horizon);
    }
  });

  it("reads a decimal comma like a decimal point", () => {
    const draft = Object.fromEntries(ROI_FIELDS.map((field) => [field, String(example[field])]));
    const comma = validateRoi({ ...draft, minutes: "7,5", hourlyCost: "21,35", runCost: "39,9" }).inputs!;
    const point = validateRoi({ ...draft, minutes: "7.5", hourlyCost: "21.35", runCost: "39.9" }).inputs!;
    expect(comma).toEqual(point);
    expect(breakEvenVolume(comma)).toEqual(breakEvenVolume(point));
  });
});

describe("comparison of two options", () => {
  it.each(vectors.comparisons.map((v) => [v.name, v] as const))("%s", (_, { shared, a, b, expected }) => {
    const found = compareVariants(shared as SharedInputs, a as VariantInputs, b as VariantInputs);
    for (const side of ["a", "b"] as const) {
      for (const key of DIFFERENCE_KEYS) close(found[side].result[key], expected[side][key], `${side}.${key}`);
      expect(found[side].breakEven.volume, `${side} volume`).toBe(expected[side].breakEvenVolume);
    }
    for (const key of DIFFERENCE_KEYS) close(found.difference[key], expected.difference[key], `difference.${key}`);
    expect(found.outcome).toBe(expected.outcome);
  });

  it("splits the inputs into one shared process and what each option brings, with nothing left over", () => {
    expect([...SHARED_FIELDS, ...VARIANT_FIELDS].sort()).toEqual([...ROI_FIELDS].sort());
  });

  it("gives the opposite answer when the options change places", () => {
    for (const { shared, a, b } of vectors.comparisons) {
      const forward = compareVariants(shared, a, b);
      const back = compareVariants(shared, b, a);
      expect(back.a).toEqual(forward.b);
      expect(back.outcome).toBe({ a: "b", b: "a", equal: "equal", neither: "neither" }[forward.outcome]);
      for (const key of DIFFERENCE_KEYS) {
        if (forward.difference[key] === null) expect(back.difference[key]).toBeNull();
        else expect(back.difference[key]! + forward.difference[key]!).toBeCloseTo(0, 9);
      }
    }
  });
});
