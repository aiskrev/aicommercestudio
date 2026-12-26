import type { Locale } from "@/i18n/config";
import { fillText } from "@/i18n/project-delivery";
import { type ValueReportTexts, valueReportTexts } from "@/i18n/value-report";

export type MetricKey = keyof ValueReportTexts["metrics"];
/** Amounts, counts and shares arrive as decimal strings, exactly as the server calculated them. */
export type ReportMetric = {
  key: MetricKey;
  state: keyof ValueReportTexts["states"];
  unit: "count" | "percent" | "minutes" | "money";
  value: string | null;
  currency: string | null;
  numerator: string | null;
  denominator: string | null;
  source: string | null;
  covered_from: string | null;
  covered_to: string | null;
  as_of: string | null;
  reason: keyof ValueReportTexts["reasons"] | null;
};
export type ReportPayload = {
  period: string;
  starts_on: string;
  ends_on: string;
  complete: boolean;
  synthetic: boolean;
  metrics: ReportMetric[];
  incidents: { number: number; title: string; severity: string; detected_on: string; resolved_on: string | null }[];
  tasks: { ref: string; title: string; done_on: string }[];
  checks: { ref: string; title: string; passed: boolean; checked_on: string }[];
  support_costs: { ref: string; title: string; amount: string; currency: string }[];
  next_actions: string[];
  limitations: string[];
  duplicates_ignored: number;
};
export type ReportVersion = {
  period: string;
  version: number;
  status: "approved" | "superseded";
  synthetic: boolean;
  approved_at: string;
  superseded_at: string | null;
  correction_reason: string | null;
};

const tag = (locale: Locale) => (locale === "bg" ? "bg-BG" : "en-GB");

/** A calendar date ("2026-11-30") or a moment, in the zone the reports use. */
export function reportDate(value: string, locale: Locale): string {
  const plain = /^\d{4}-\d{2}-\d{2}$/.test(value);
  return new Intl.DateTimeFormat(tag(locale), { day: "numeric", month: "long", year: "numeric", timeZone: plain ? "UTC" : "Europe/Sofia" }).format(new Date(plain ? `${value}T00:00:00Z` : value));
}

export const reportMonth = (period: string, locale: Locale) =>
  new Intl.DateTimeFormat(tag(locale), { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${period}-01T00:00:00Z`));

export const reportMoney = (amount: string, currency: string, locale: Locale) =>
  new Intl.NumberFormat(tag(locale), { style: "currency", currency, minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(Number(amount));

const number = (value: string, locale: Locale, digits?: number) =>
  new Intl.NumberFormat(tag(locale), { minimumFractionDigits: digits, maximumFractionDigits: digits ?? 2 }).format(Number(value));

/** The value in words the reader can use, or null when there is none: the caller then shows the state instead. */
export function metricValue(metric: ReportMetric, locale: Locale): string | null {
  if (metric.value === null || metric.state === "not_measured" || metric.state === "no_denominator") return null;
  if (metric.unit === "money") return metric.currency ? reportMoney(metric.value, metric.currency, locale) : null;
  if (metric.unit === "percent") return `${number(metric.value, locale, 2)}${locale === "bg" ? " " : ""}%`;
  if (metric.unit === "minutes") return fillText(valueReportTexts[locale].minutes, { value: number(metric.value, locale) });
  return number(metric.value, locale);
}

/** From what the value was calculated ("190 of 200"), when both sides are known. */
export function metricBasis(metric: ReportMetric, locale: Locale): string | null {
  const template = valueReportTexts[locale].basis[metric.key];
  if (!template || metric.state === "not_measured" || metric.denominator === null) return null;
  if (template.includes("{numerator}") && metric.numerator === null) return null;
  const part = metric.numerator === null ? null : metric.unit === "money" && metric.currency ? reportMoney(metric.numerator, metric.currency, locale) : number(metric.numerator, locale);
  return fillText(template, { numerator: part, denominator: number(metric.denominator, locale) });
}
