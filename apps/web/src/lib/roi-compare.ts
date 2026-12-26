import { ROI_BOUNDS, type RoiInputs, type RoiResult, calculateRoi } from "@/lib/roi";

/**
 * Two additions on top of the ROI formulas of lib/roi.ts, which stay the only place where money is calculated:
 * the smallest monthly volume at which a solution pays back, and a comparison of two options for the same process.
 * Method: docs/ROI_AND_FINDER.md.
 *
 * "Pays back" means exactly what the calculator shows as a payback period no longer than the horizon:
 *
 *   N > 0   and   T × N ≥ I        (N net monthly benefit, T horizon in months, I one-time cost)
 *
 * The saving grows in proportion to the volume (S = V × s, s = saving per task after the realisation share), the
 * costs do not, so the smallest volume is ⌈(I / T + K) / s⌉, checked against calculateRoi at V and at V − 1.
 * Running costs are taken as entered: a fee that grows with the volume raises the real threshold.
 */

/** The process and the period: one value for both options, so that the comparison is on the same basis (EUR). */
export const SHARED_FIELDS = ["volume", "minutes", "hourlyCost", "horizon", "realization"] as const;
/** What differs from one option to the other. */
export const VARIANT_FIELDS = ["coverage", "timeReduction", "reviewMinutes", "exceptionRate", "implementationCost", "runCost", "maintenanceCost"] as const;
export type SharedField = (typeof SHARED_FIELDS)[number];
export type VariantField = (typeof VARIANT_FIELDS)[number];
export type SharedInputs = Pick<RoiInputs, SharedField>;
export type VariantInputs = Pick<RoiInputs, VariantField>;

/** Kinds of options; a label only, it changes no number. */
export const VARIANT_KINDS = ["rules", "ai_review", "integration", "other"] as const;
export type VariantKind = (typeof VARIANT_KINDS)[number];

/** Binary rounding must not move a threshold that is exact on paper. */
const TOLERANCE = 1e-9;

function resultPaysBack({ realizedSavings, runningCosts, netMonthly, investment, horizon }: RoiResult): boolean {
  const cost = investment + horizon * runningCosts;
  return netMonthly > TOLERANCE * runningCosts && horizon * realizedSavings >= cost * (1 - TOLERANCE);
}

/** Whether the one-time and the running costs are covered within the horizon. */
export const paysBack = (inputs: RoiInputs): boolean => resultPaysBack(calculateRoi(inputs));

/**
 * Why no volume is enough. `no_coverage`: nothing is automated. `no_time_saved`: review and exceptions take as much
 * time as the automation saves, or more. `no_realization`: the released time is not counted as a saving.
 * `above_limit`: the threshold is higher than the largest volume of the calculator.
 */
export type BreakEvenReason = "no_coverage" | "no_time_saved" | "no_realization" | "above_limit";

export interface BreakEven {
  /** Smallest whole number of tasks per month that pays back, or null with a reason. */
  volume: number | null;
  reason: BreakEvenReason | null;
  /** Realised saving per task (EUR); zero or negative when there is no threshold. */
  savingPerTask: number;
  /** What the savings must cover each month: I / T + K (EUR). */
  neededPerMonth: number;
  /** The check: net result over the horizon at that volume and with one task fewer. */
  netAtVolume: number | null;
  netBelowVolume: number | null;
}

/** The entered volume plays no part: the threshold depends on the other inputs only. */
export function breakEvenVolume(inputs: RoiInputs): BreakEven {
  const one = calculateRoi({ ...inputs, volume: 1 });
  const base = { savingPerTask: one.realizedSavings, neededPerMonth: one.investment / one.horizon + one.runningCosts };
  const none = (reason: BreakEvenReason): BreakEven => ({ ...base, volume: null, reason, netAtVolume: null, netBelowVolume: null });

  if (inputs.coverage === 0) return none("no_coverage");
  if (one.hoursReleased <= TOLERANCE * one.currentHours) return none("no_time_saved");
  if (inputs.realization === 0) return none("no_realization");

  const { max } = ROI_BOUNDS.volume;
  const exact = base.neededPerMonth / base.savingPerTask;
  if (exact > max + 1) return none("above_limit");
  let volume = Math.max(1, Math.ceil(exact));
  while (volume > 1 && paysBack({ ...inputs, volume: volume - 1 })) volume -= 1;
  while (volume <= max && !paysBack({ ...inputs, volume })) volume += 1;
  if (volume > max) return none("above_limit");
  const net = (tasks: number) => calculateRoi({ ...inputs, volume: tasks }).netHorizon;
  return { ...base, volume, reason: null, netAtVolume: net(volume), netBelowVolume: net(volume - 1) };
}

export interface VariantResult {
  result: RoiResult;
  breakEven: BreakEven;
  paysBack: boolean;
}

export const DIFFERENCE_KEYS = ["hoursReleased", "realizedSavings", "investment", "runningCosts", "netMonthly", "netHorizon", "paybackMonths"] as const;
export type DifferenceKey = (typeof DIFFERENCE_KEYS)[number];

export interface RoiComparison {
  a: VariantResult;
  b: VariantResult;
  /** Option B minus option A; null when one of them has no payback period. */
  difference: Record<DifferenceKey, number | null>;
  /** The option with the higher net result over the horizon; `neither` when no option pays back within it. */
  outcome: "a" | "b" | "equal" | "neither";
}

/** Two options for one process: the shared inputs are given once, so they cannot differ. */
export function compareVariants(shared: SharedInputs, a: VariantInputs, b: VariantInputs): RoiComparison {
  const evaluate = (variant: VariantInputs): VariantResult => {
    const inputs = { ...shared, ...variant };
    const result = calculateRoi(inputs);
    return { result, breakEven: breakEvenVolume(inputs), paysBack: resultPaysBack(result) };
  };
  const first = evaluate(a);
  const second = evaluate(b);
  const difference = Object.fromEntries(
    DIFFERENCE_KEYS.map((key) => {
      const [x, y] = [first.result[key], second.result[key]];
      return [key, x === null || y === null ? null : y - x];
    }),
  ) as RoiComparison["difference"];
  const gap = second.result.netHorizon - first.result.netHorizon;
  const higher = Math.abs(gap) < 0.005 ? "equal" : gap > 0 ? "b" : "a";
  return { a: first, b: second, difference, outcome: first.paysBack || second.paysBack ? higher : "neither" };
}
