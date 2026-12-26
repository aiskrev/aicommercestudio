import { describe, expect, it } from "vitest";

import { proposalTexts } from "@/i18n/admin/proposals";
import { todayTexts } from "@/i18n/admin/today";
import { duration, plainDate, reasonText, TODAY_GROUPS, workingTime } from "@/lib/crm-today";

const reason = (code: string, extra: object = {}) => ({ code, on: null, at: null, detail: null, ...extra });

describe("day screen texts", () => {
  it.each([
    [0, "0 мин"],
    [59, "59 мин"],
    [60, "1 ч"],
    [125, "2 ч 5 мин"],
    [1440, "1 ден"],
    [1500, "1 ден 1 ч"],
    [1445, "1 ден"],
    [2880, "2 дни"],
    [-5, "0 мин"],
  ])("says %i calendar minutes as %s", (minutes, expected) => {
    expect(duration(minutes, "bg")).toBe(expected);
  });

  it("counts working time in hours, never in days", () => {
    expect(workingTime(0, "en")).toBe("0 min");
    expect(workingTime(540, "en")).toBe("9 h");
    expect(workingTime(3000, "en")).toBe("50 h");
    expect(workingTime(61, "bg")).toBe("1 ч 1 мин");
  });

  it("writes a calendar date without moving it to another day", () => {
    expect(plainDate("2026-12-26", "en")).toBe("26 Dec 2026");
    expect(plainDate("2027-01-01", "bg")).toMatch(/^1.*2027/);
  });

  it("puts what staff typed into the sentence as it is", () => {
    expect(reasonText(reason("task_overdue", { on: "2026-12-20", detail: "Обади се за {on} $& офертата" }), "bg")).toContain("Обади се за {on} $& офертата");
    expect(reasonText(reason("work_planned", { on: "2026-12-30", detail: "Среща" }), "en")).toBe("Coming up: Среща (by 30 Dec 2026)");
    expect(reasonText(reason("work_planned", { detail: "Среща" }), "en")).toBe("Coming up: Среща");
    expect(reasonText(reason("quotation_sent", { on: "2026-12-30", at: "2026-12-20T10:00:00Z" }), "en")).not.toContain("by ");
  });

  it("shows an unknown reason as stored", () => {
    expect(reasonText(reason("something_new", { detail: "x" }), "bg")).toBe("something_new: x");
  });

  it("has every group, reason and message in both languages, with the same placeholders", () => {
    const paths = (value: unknown, prefix = ""): string[] =>
      typeof value === "string" ? [`${prefix}:${(value.match(/\{\w+\}/g) ?? []).sort().join()}`] : Object.entries(value as object).flatMap(([key, child]) => paths(child, `${prefix}/${key}`));
    for (const texts of [todayTexts, proposalTexts]) expect(paths(texts.en).sort()).toEqual(paths(texts.bg).sort());
    for (const group of TODAY_GROUPS) expect(todayTexts.bg.groups[group]).toBeTruthy();
  });
});
