import type { FactInput } from "@/lib/project-brief";
import type { RoiField, RoiInputs, RoiResult } from "@/lib/roi";

/**
 * What each tool may hand over to the project brief. An adapter names every value on purpose: process descriptions,
 * names, free text and full answer sets never pass through here.
 */
export function roiFacts(inputs: RoiInputs, result: RoiResult, fromEstimate: readonly RoiField[] = []): FactInput {
  const cost = (field: "implementationCost" | "runCost" | "maintenanceCost") =>
    fromEstimate.includes(field) ? { value: inputs[field], origin: "estimate" as const } : inputs[field];
  return {
    volume: inputs.volume,
    minutes: inputs.minutes,
    hourly_cost: inputs.hourlyCost,
    coverage: inputs.coverage,
    time_reduction: inputs.timeReduction,
    review_minutes: inputs.reviewMinutes,
    exception_rate: inputs.exceptionRate,
    implementation_cost: cost("implementationCost"),
    run_cost: cost("runCost"),
    maintenance_cost: cost("maintenanceCost"),
    horizon: inputs.horizon,
    realization: inputs.realization,
    hours_released: result.hoursReleased,
    realized_savings: result.realizedSavings,
    net_monthly: result.netMonthly,
    payback_months: result.paybackMonths,
    net_horizon: result.netHorizon,
  };
}
