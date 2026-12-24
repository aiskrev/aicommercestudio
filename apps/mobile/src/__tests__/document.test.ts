import { siteContent } from "@/core/content";
import { calculateScenarios, type RoiInputs } from "@/core/generated/roi";
import { bg } from "@/i18n/bg";
import { en } from "@/i18n/en";
import { compareRoi } from "@/features/roi/compare";
import type { Project } from "@/data/projects";
import { buildSections, defaultSelection, fileName, toHtml, toText } from "@/features/export/document";

const project: Project = { id: "p", kind: "automation", name: `<script>alert("х")</script> & 'Поръчки'`, archived: false, createdAt: 0, updatedAt: 0, brief: { answers: {}, edited: { goals: "<img src=x onerror=alert(1)>\n<SCRIPT>alert(2)</SCRIPT>\nВтора цел" } }, notes: "само за мен", services: ["automation"], copiedFrom: null };
const inputs: RoiInputs = { volume: 400, minutes: 12, hourlyCost: 18, coverage: 70, timeReduction: 60, reviewMinutes: 1, exceptionRate: 5, implementationCost: 3000, runCost: 60, maintenanceCost: 90, horizon: 12, realization: 50 };
const meta = { project, locale: "bg" as const, appVersion: "0.1.0", now: 0 };
const roi = { tool: "roi" as const, draft: { values: {} }, inputs, result: calculateScenarios(inputs), modelVersion: "2026-11.1", savedAt: 1 };

test("the document escapes everything the user typed and loads nothing", () => {
  const sections = buildSections(project, { roi }, "bg");
  const html = toHtml(sections, meta);
  expect(html).not.toMatch(/<script|<img|<[^>]*\bsrc=|https?:/i);
  expect(html).toContain("&lt;script&gt;");
  expect(html).toContain("&lt;SCRIPT&gt;");
  expect(html).toContain("Втора цел");
  expect(html).toContain("default-src 'none'");
});
test("notes are offered but are off by default", () => {
  const sections = buildSections(project, {}, "bg");
  expect(sections.map((s) => s.key)).toContain("notes");
  expect(defaultSelection(sections)).not.toContain("notes");
  expect(toText(sections.filter((s) => defaultSelection(sections).includes(s.key)), meta)).not.toContain("само за мен");
});
test("a very long summary is exported whole", () => {
  const long = Array.from({ length: 400 }, (_, i) => `Ред ${i}: ${"дълъг текст ".repeat(10)}`).join("\n");
  const text = toText(buildSections({ ...project, brief: { answers: {}, edited: { goals: long } } }, {}, "bg"), meta);
  expect(text).toContain("Ред 0:");
  expect(text).toContain("Ред 399:");
});
test("file names are safe in Cyrillic", () => {
  expect(fileName("Обработка / на: поръчки?")).toBe("Обработка-на-поръчки.pdf");
  expect(fileName("///")).toBe("project.pdf");
});

test("different periods are not subtracted until the user aligns them", () => {
  const save = (horizon: number, modelVersion = "2026-11.1") => ({ inputs: { ...inputs, horizon }, result: calculateScenarios({ ...inputs, horizon }), modelVersion, savedAt: 1 });
  const row = (c: ReturnType<typeof compareRoi>, key: string) => c.rows.find((r) => r.key === key)!;
  const different = compareRoi(save(12), save(24), "base");
  expect(row(different, "netHorizon").difference).toBeNull();
  expect(row(different, "netMonthly").difference).toBe(0);
  expect(row(compareRoi(save(12), save(24), "base", 12), "netHorizon").difference).toBe(0);
  const old = compareRoi(save(12, "2025-01.1"), save(12), "base");
  expect(old.canAlign).toBe(false);
  expect(old.rows.every((r) => r.difference === null)).toBe(true);
});

/** Paths of all texts, with their placeholders. */
const shape = (value: unknown, at = ""): string[] =>
  typeof value === "string" ? [`${at} ${(value.match(/\{\w+\}/g) ?? []).sort().join()}`] : Object.entries(value as object).flatMap(([k, v]) => shape(v, `${at}.${k}`));
test("both languages have the same texts and placeholders", () => {
  expect(shape(en)).toEqual(shape(bg));
  const site = (locale: "bg" | "en") => shape(siteContent(locale)).map((line) => line.split(" ")[0]);
  expect(site("en")).toEqual(site("bg"));
});
