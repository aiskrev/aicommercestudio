import type { RoiInputs, RoiResult, RoiScenario } from "@/core/generated/roi";
import { ROI_FIELDS, ROI_MODEL_VERSION, calculateScenarios } from "@/core/generated/roi";
import type { SavedRoi } from "@/features/roi/model";

/** Metrics that depend on the horizon mean different things when the horizons differ. */
const PERIOD_KEYS = ["netHorizon", "roiPercent"] as const;
export const COMPARE_KEYS = ["netMonthly", "paybackMonths", "net12", "netHorizon", "roiPercent", "hoursReleased", "realizedSavings", "currentCost", "futureCost", "runningCosts", "investment"] as const;
export type CompareKey = (typeof COMPARE_KEYS)[number];

export interface CompareRow { key: CompareKey; a: number | null; b: number | null; /** b − a; null when there is nothing meaningful to subtract. */ difference: number | null; comparable: boolean }
export interface Comparison {
  rows: CompareRow[];
  a: RoiResult;
  b: RoiResult;
  samePeriod: boolean;
  sameModel: boolean;
  /** Both results can be recalculated for one period: same current model. */
  canAlign: boolean;
  inputs: { field: keyof RoiInputs; a: number; b: number }[];
}

export function compareRoi(first: SavedRoi, second: SavedRoi, scenario: RoiScenario, alignTo?: number): Comparison {
  const sameModel = first.modelVersion === second.modelVersion;
  const canAlign = sameModel && first.modelVersion === ROI_MODEL_VERSION;
  const at = (saved: SavedRoi) => (alignTo && canAlign ? calculateScenarios({ ...saved.inputs, horizon: alignTo }) : saved.result)[scenario];
  const a = at(first);
  const b = at(second);
  const samePeriod = a.horizon === b.horizon;
  const rows = COMPARE_KEYS.map((key): CompareRow => {
    const comparable = sameModel && (samePeriod || !(PERIOD_KEYS as readonly string[]).includes(key));
    const [x, y] = [a[key], b[key]];
    return { key, a: x, b: y, comparable, difference: comparable && x !== null && y !== null ? y - x : null };
  });
  return { rows, a, b, samePeriod, sameModel, canAlign, inputs: ROI_FIELDS.filter((f) => first.inputs[f] !== second.inputs[f]).map((field) => ({ field, a: first.inputs[field], b: second.inputs[field] })) };
}
