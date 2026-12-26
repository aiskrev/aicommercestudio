import type { Locale, SiteContent } from "@/core/content";
import { fill } from "@/core/content";
import { breakEvenVolume } from "@/core/generated/roi-compare";
import { ROI_BOUNDS, ROI_FIELDS, ROI_MODEL_VERSION, type RoiDraft, type RoiField, type RoiInputs, type RoiResult, type RoiScenario, SCENARIO_KEYS, calculateScenarios, validateRoi, workedSteps } from "@/core/generated/roi";
import type { ToolRecord } from "@/data/projects";
import type { UiText } from "@/i18n";
import { formatEur, formatNumber } from "@/lib/format";

export type RoiOrigin = "team" | "finder";
/** The calculator form: raw text per field, plus where a value came from. */
export interface RoiForm {
  values: RoiDraft;
  description: string;
  origin: Partial<Record<RoiField | "description", RoiOrigin>>;
}
export type ScenarioResults = Record<RoiScenario, RoiResult>;
export interface SavedRoi { inputs: RoiInputs; result: ScenarioResults; modelVersion: string; savedAt: number }

export function toRoiForm(raw: unknown): RoiForm {
  const value = (raw && typeof raw === "object" ? raw : {}) as Partial<RoiForm>;
  return { values: { ...(value.values ?? {}) }, description: value.description ?? "", origin: { ...(value.origin ?? {}) } };
}

export function savedRoi(record: ToolRecord | undefined): SavedRoi | null {
  if (!record?.inputs || !record.result || !record.modelVersion || record.savedAt === null) return null;
  return { inputs: record.inputs as RoiInputs, result: record.result as ScenarioResults, modelVersion: record.modelVersion, savedAt: record.savedAt };
}

/** Editing a field makes the value the user's own, whatever tool it came from. */
export function editField(form: RoiForm, field: RoiField, value: string): RoiForm {
  const { [field]: _removed, ...origin } = form.origin;
  return { ...form, values: { ...form.values, [field]: value }, origin };
}

/** From the process analysis: the name only. */
export const withProcess = (form: RoiForm, name: string): RoiForm => ({ ...form, description: name, origin: { ...form.origin, description: "finder" } });

export interface TeamCosts { implementationCost: number; runCost: number; maintenanceCost: number }
/** From the AI team: the three costs only, never savings. */
export function withTeamCosts(form: RoiForm, costs: TeamCosts): RoiForm {
  const fields = ["implementationCost", "runCost", "maintenanceCost"] as const;
  return {
    ...form,
    values: { ...form.values, ...Object.fromEntries(fields.map((f) => [f, String(Math.round(costs[f]))])) },
    origin: { ...form.origin, ...Object.fromEntries(fields.map((f) => [f, "team" as const])) },
  };
}

export function calculate(form: RoiForm) {
  const { inputs, errors } = validateRoi(form.values);
  return { inputs, errors, results: inputs ? calculateScenarios(inputs) : null };
}

export const sameInputs = (a: RoiInputs, b: RoiInputs) => ROI_FIELDS.every((field) => a[field] === b[field]);

type RoiText = SiteContent["roi"];

export function paybackText(t: RoiText, result: RoiResult, locale: Locale): string {
  if (result.paybackMonths === null) return t.result.paybackNever;
  if (result.paybackMonths === 0) return t.result.paybackImmediate;
  return fill(t.result.paybackValue, { months: formatNumber(result.paybackMonths, locale) });
}
export const roiText = (t: RoiText, result: RoiResult, locale: Locale) =>
  result.roiPercent === null ? t.result.roiUndefined : `${formatNumber(result.roiPercent, locale, 0)}%`;

/** The smallest volume that pays back within the period, or why there is none. */
export function breakEvenText(t: UiText["roi"], inputs: RoiInputs, locale: Locale): { value: string | null; text: string } {
  const { volume, reason } = breakEvenVolume(inputs);
  const number = (value: number) => formatNumber(value, locale, 0);
  if (volume === null) return { value: null, text: fill(t.breakEvenReasons[reason!], { max: number(ROI_BOUNDS.volume.max) }) };
  return { value: fill(t.breakEvenValue, { n: number(volume) }), text: fill(t.breakEvenText, { months: inputs.horizon, volume: number(inputs.volume) }) };
}

const MONEY = new Set(["R", "C0", "S", "K", "N", "I"]);
/** The base calculation with the user's numbers in each formula. */
export function workedLines(t: RoiText, inputs: RoiInputs, result: RoiResult, locale: Locale): string[] {
  const format = (key: string, value: number) => (MONEY.has(key) ? formatEur(value, locale) : formatNumber(value, locale, key === "roi" || key === "V" || key === "T" ? 0 : 1));
  return workedSteps(inputs, result).map((step) => fill(t.worked.steps[step.key], Object.fromEntries(Object.entries(step.values).map(([k, v]) => [k, format(k, v)]))));
}

export interface MetricRow { key: string; label: string; value: string; raw: number | null; negative: boolean }
export function metricRows(t: RoiText, result: RoiResult, locale: Locale): MetricRow[] {
  const r = t.result;
  const money = (key: string, label: string, value: number, signed = false): MetricRow => ({ key, label, value: formatEur(value, locale), raw: value, negative: signed && value < 0 });
  const rows: MetricRow[] = [
    money("netMonthly", r.netMonthly, result.netMonthly, true),
    { key: "payback", label: r.payback, value: paybackText(t, result, locale), raw: result.paybackMonths, negative: result.paybackMonths === null },
    money("net12", r.net12, result.net12, true),
  ];
  if (result.horizon !== 12) rows.push(money("netHorizon", fill(r.netHorizon, { months: result.horizon }), result.netHorizon, true));
  rows.push(
    { key: "roi", label: fill(r.roi, { months: result.horizon }), value: roiText(t, result, locale), raw: result.roiPercent, negative: (result.roiPercent ?? 0) < 0 },
    { key: "hours", label: result.hoursReleased >= 0 ? r.hoursReleased : r.hoursReleasedNegative, value: fill(r.hoursUnit, { hours: formatNumber(Math.abs(result.hoursReleased), locale) }), raw: result.hoursReleased, negative: result.hoursReleased < 0 },
    money("capacityValue", r.capacityValue, result.capacityValue, true),
    money("realizedSavings", r.realizedSavings, result.realizedSavings, true),
    money("currentCost", r.currentCost, result.currentCost),
    money("futureCost", r.futureCost, result.futureCost),
    money("runningCosts", r.runningCosts, result.runningCosts),
    money("investment", r.investment, result.investment),
  );
  return rows;
}

export { ROI_FIELDS, ROI_MODEL_VERSION, SCENARIO_KEYS };
