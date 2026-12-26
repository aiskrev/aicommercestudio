import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { projectBriefSpec, type FactSpec } from "@/lib/project-brief-spec";
import { TOOLS } from "@/lib/tools";

const FILE = resolve(__dirname, "project-brief-spec.json");
const spec = projectBriefSpec();
const facts = Object.entries(spec.tools).flatMap(([tool, t]) => Object.entries(t.facts).map(([key, fact]) => [`${tool}.${key}`, fact] as [string, FactSpec]));

describe("project brief contract", () => {
  it("equals the generated file (regenerate with UPDATE_PROJECT_BRIEF_SPEC=1, then copy it to apps/api/app/brief/spec.json)", () => {
    const current = JSON.parse(JSON.stringify(spec));
    if (process.env.UPDATE_PROJECT_BRIEF_SPEC === "1") writeFileSync(FILE, `${JSON.stringify(current)}\n`, "utf-8");
    expect(JSON.parse(readFileSync(FILE, "utf-8"))).toEqual(current);
  });

  it("covers every tool of the site", () => {
    expect(TOOLS.map((tool) => tool.key).filter((key) => !(key in spec.tools))).toEqual([]);
  });

  it("names everything in both languages", () => {
    const texts: [string, { bg: string; en: string }][] = [
      ...Object.entries({ ...spec.goals, ...spec.nextSteps, ...spec.constraints, ...spec.questions }),
      ...Object.entries(spec.tools).map(([key, tool]) => [key, tool.title] as [string, { bg: string; en: string }]),
      ...facts.map(([key, fact]) => [key, fact.label] as [string, { bg: string; en: string }]),
      ...facts.flatMap(([key, fact]) => Object.entries(fact.options ?? {}).map(([k, v]) => [`${key}.${k}`, v] as [string, { bg: string; en: string }])),
    ];
    for (const [key, value] of texts) {
      expect(value?.bg?.trim(), `${key} bg`).toBeTruthy();
      expect(value?.en?.trim(), `${key} en`).toBeTruthy();
      expect(/[а-яА-Я]/.test(value.en), `${key} en`).toBe(false);
    }
  });

  it("marks every amount of money, so that amounts can be left out together", () => {
    for (const [key, fact] of facts) expect(Boolean(fact.money), key).toBe(Boolean(fact.unit?.startsWith("eur")));
  });

  it("has no free text", () => {
    for (const [key, fact] of facts) {
      if (fact.type === "number") expect([typeof fact.min, typeof fact.max], key).toEqual(["number", "number"]);
      else expect(Object.keys(fact.options ?? {}).length, key).toBeGreaterThan(0);
    }
  });
});
