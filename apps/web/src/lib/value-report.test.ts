import { describe, expect, it } from "vitest";

import { valueReportTexts } from "@/i18n/value-report";
import example from "@/lib/value-report-example.json";
import { metricBasis, metricValue, type ReportMetric, type ReportPayload, reportDate, reportMonth } from "@/lib/value-report";
import { fromForm, previousMonth, type ReportForm, type ReportInputs, toForm } from "@/lib/value-report-inputs";

const metric = (over: Partial<ReportMetric>): ReportMetric => ({
  key: "incidents", state: "measured", unit: "count", value: "0", currency: null, numerator: null, denominator: null, source: "Монитор", covered_from: null, covered_to: null, as_of: null, reason: null, ...over,
});
const plain = (value: string | null) => value?.replace(/\s/g, " ") ?? null;

describe("numbers of the monthly report", () => {
  it.each([
    [{ value: "0" }, "0"],
    [{ value: "0", state: "not_measured" as const }, null],
    [{ value: null, state: "not_measured" as const }, null],
    [{ key: "availability" as const, unit: "percent" as const, value: "99.99" }, "99,99 %"],
    [{ key: "availability" as const, unit: "percent" as const, value: "100.00", state: "not_measured" as const }, null],
    [{ key: "checks_passed" as const, unit: "percent" as const, value: null, state: "no_denominator" as const }, null],
    [{ key: "time_to_resolve" as const, unit: "minutes" as const, value: "70" }, "70 мин."],
    [{ key: "ai_cost_total" as const, unit: "money" as const, value: "3.8000", currency: null }, null], // an amount without a currency is not shown
  ])("%#: shows a value only when there is one", (over, expected) => {
    expect(plain(metricValue(metric(over), "bg"))).toBe(expected);
  });

  it("keeps the small amounts of a cost per run and their currency", () => {
    const cost = metric({ key: "cost_per_success", unit: "money", value: "0.0234", currency: "EUR", numerator: "4.4460", denominator: "190" });
    expect(plain(metricValue(cost, "en"))).toBe("€0.0234");
    expect(plain(metricValue(cost, "bg"))).toMatch(/^0,0234 (€|EUR|евро)/);
    expect(plain(metricBasis(cost, "en"))).toBe("€4.446 for 190 successful runs");
  });

  it("names both sides of a share, and only when they are known", () => {
    expect(metricBasis(metric({ key: "human_reviews", unit: "percent", value: "20.00", numerator: "40", denominator: "200" }), "bg")).toBe("Прегледани: 40 от 200");
    expect(metricBasis(metric({ key: "human_reviews", unit: "percent", value: null, state: "not_measured" }), "bg")).toBeNull();
    expect(metricBasis(metric({ key: "incidents" }), "bg")).toBeNull();
  });

  it("reads dates as calendar days and moments in Sofia", () => {
    expect(reportDate("2026-11-30", "en")).toBe("30 November 2026");
    expect(reportDate("2026-12-31T22:30:00Z", "en")).toBe("1 January 2027");
    expect(reportMonth("2026-12", "en")).toBe("December 2026");
  });
});

describe("the public example", () => {
  it("is marked as invented, has every metric with a text in both languages, and shows money of no price list", () => {
    for (const locale of ["bg", "en"] as const) {
      const report = example[locale] as ReportPayload;
      const texts = valueReportTexts[locale];
      expect(report.synthetic).toBe(true);
      expect(report.metrics.map((item) => item.key).sort()).toEqual(Object.keys(texts.metrics).sort());
      for (const text of Object.values(texts.metrics)) expect(text.name && text.definition).toBeTruthy();
      expect(report.support_costs).toEqual([]);
      // A month that was not watched from end to end is never shown as fully available.
      expect(report.metrics.find((item) => item.key === "availability")).toMatchObject({ state: "partial", value: "99.86" });
    }
    const numbers = (locale: "bg" | "en") => example[locale].metrics.map((item) => [item.key, item.value, item.numerator, item.denominator]);
    expect(numbers("bg")).toEqual(numbers("en"));
  });

  it("has the same text keys in both languages and promises nothing", () => {
    const keys = (value: unknown, path = ""): string[] =>
      value && typeof value === "object" ? Object.entries(value).flatMap(([key, item]) => keys(item, `${path}.${key}`)) : [path];
    expect(keys(valueReportTexts.en)).toEqual(keys(valueReportTexts.bg));
    expect(JSON.stringify(valueReportTexts.en)).not.toMatch(/[А-Яа-я]/);
    expect(JSON.stringify(valueReportTexts)).not.toMatch(/гаранти|guarantee|24\/7|\bSLA\b|спестя|saving|synthetic data|—/i);
  });
});

const INPUTS: ReportInputs = {
  incident_monitoring: { source: "Монитор", from_day: 1, to_day: 30 },
  run_monitoring: null,
  availability: { source: "Монитор", observed_minutes: 43200, down_minutes: 5, checked_at: "2026-11-30T12:00:00Z" },
  tasks: [{ ref: "T-1", title: "Обновена страница", done_on: "2026-11-05" }],
  checks: [{ ref: "C-1", title: "Архив", passed: false, checked_on: "2026-11-06" }],
  support_costs: [],
  human_review: { source: "Дневник", reviewed: 4, rejected: 0 },
  next_actions: ["Преглед на архива"],
  limitations: [],
};
const EMPTY = toForm({ incident_monitoring: null, run_monitoring: null, availability: null, tasks: null, checks: null, support_costs: null, human_review: null, next_actions: [], limitations: [] });

describe("the staff form of a report", () => {
  it("comes back unchanged, and keeps 'not filled in' apart from 'none'", () => {
    expect(fromForm(toForm(INPUTS))).toEqual({ inputs: INPUTS, problems: null });
    const empty = fromForm(EMPTY).inputs;
    expect(empty).toMatchObject({ tasks: null, checks: null, support_costs: null, availability: null, incident_monitoring: null });
    expect(fromForm({ ...EMPTY, tasks: { complete: true, text: "" } }).inputs?.tasks).toEqual([]);
  });

  it.each<[string, Partial<ReportForm>, { field: keyof ReportForm; line: number | null }]>([
    ["a list that is not confirmed", { tasks: { complete: false, text: "T-1 | Нещо | 2026-11-01" } }, { field: "tasks", line: null }],
    ["a line without a date", { tasks: { complete: true, text: "T-1 | Нещо | 2026-11-01\nT-2 | Друго" } }, { field: "tasks", line: 2 }],
    ["a check without a result", { checks: { complete: true, text: "C-1 | Архив | да | 2026-11-01" } }, { field: "checks", line: 1 }],
    ["a cost without a currency", { costs: { complete: true, text: "F-1 | Домейн | 10" } }, { field: "costs", line: 1 }],
    ["minutes without a source", { availability: { source: "", observed: "100", down: "0", checked: "2026-11-30" } }, { field: "availability", line: null }],
    ["a source without minutes", { availability: { source: "Монитор", observed: "", down: "", checked: "" } }, { field: "availability", line: null }],
    ["a source without days", { incidents: { source: "Монитор", from: "1", to: "" } }, { field: "incidents", line: null }],
    ["reviews without a source", { review: { source: "", reviewed: "3", rejected: "0" } }, { field: "review", line: null }],
  ])("refuses %s instead of dropping it", (_name, over, problem) => {
    expect(fromForm({ ...EMPTY, ...over })).toEqual({ inputs: null, problems: [problem] });
  });

  it("reads a cost with a decimal comma as text, without rounding", () => {
    expect(fromForm({ ...EMPTY, costs: { complete: true, text: "F-1 | Домейн | 0,10 | EUR" } }).inputs?.support_costs).toEqual([{ ref: "F-1", title: "Домейн", amount: "0.10", currency: "EUR" }]);
  });

  it("proposes the month before, also in January", () => {
    expect(previousMonth(new Date(2027, 0, 3))).toBe("2026-12");
    expect(previousMonth(new Date(2026, 11, 26))).toBe("2026-11");
  });
});
