import { describe, expect, it } from "vitest";

import { localizePath, locales, toInternalPath } from "@/i18n/config";
import { demoFlowTexts } from "@/i18n/demo-flows";
import { demoFacts } from "@/lib/demo-brief";
import { DEMO_FLOW_KEYS, DEMO_NEEDS, FLOW_CASES, FLOW_STAGES } from "@/lib/demo-flow-keys";
import manifest from "@/lib/demo-flows.json";
import { DEMO_KEYS } from "@/lib/demo-slugs";
import { toItem } from "@/lib/project-brief";
import { projectBriefSpec } from "@/lib/project-brief-spec";
import { routes } from "@/lib/routes";

const sorted = (list: Iterable<string>) => [...list].sort();
const STATUSES = ["done", "flagged", "waiting", "refused", "not_needed", "not_reached", "simulated", "stopped", "pending"];

describe("demonstrations with branches", () => {
  it("use the processes, cases, decisions and stages of the server", () => {
    expect(sorted(DEMO_FLOW_KEYS)).toEqual(sorted(Object.keys(manifest.flows)));
    // A process and a scenario share one list of keys in the project brief.
    expect(DEMO_FLOW_KEYS.filter((key) => (DEMO_KEYS as readonly string[]).includes(key))).toEqual([]);
    for (const locale of locales) {
      const t = demoFlowTexts[locale];
      expect(sorted(Object.keys(t.flows))).toEqual(sorted(DEMO_FLOW_KEYS));
      expect(sorted(Object.keys(t.cases))).toEqual(sorted(FLOW_CASES));
      expect(sorted(Object.keys(t.decisions))).toEqual(sorted(manifest.decisions));
      expect(sorted(Object.keys(t.stages))).toEqual(sorted(FLOW_STAGES.map((stage) => stage.key)));
      expect(sorted(Object.keys(t.actors))).toEqual(sorted(new Set(FLOW_STAGES.map((stage) => stage.actor))));
      expect(sorted(Object.keys(t.statuses))).toEqual(sorted(STATUSES));
      expect(sorted(Object.keys(t.mine.needs))).toEqual(sorted(DEMO_NEEDS));
    }
  });

  it("have a sentence for every code the server can return and none left over", () => {
    for (const locale of locales) expect(sorted(Object.keys(demoFlowTexts[locale].codes)), locale).toEqual(manifest.codes);
  });

  it("say that the data is invented and that no model is called, and promise nothing", () => {
    expect(demoFlowTexts.bg.actors.model.text).toContain("модел не се извиква");
    expect(demoFlowTexts.en.actors.model.text).toContain("no model is called");
    for (const locale of locales) expect(JSON.stringify(demoFlowTexts[locale])).not.toMatch(/€|EUR|лв\.|ROI|ще спестите|you will save|гарантир|guarantee/i);
    expect(JSON.stringify(demoFlowTexts.en)).not.toMatch(/[а-яА-Я]/);
  });

  it("have one address per language that leads both ways", () => {
    expect(localizePath("bg", routes.demoFlows)).toBe("/bg/demo-tsentar/protsesi");
    expect(localizePath("en", routes.demoFlows)).toBe("/en/demo-centre/processes");
    expect(toInternalPath("/en/demo-centre/processes")).toBe("/en/demo-tsentar/protsesi");
  });
});

describe("what a demonstration hands over to an enquiry", () => {
  const spec = projectBriefSpec();

  it("is the scenario and the chosen need, and nothing else", () => {
    for (const scenario of DEMO_FLOW_KEYS) {
      expect(demoFacts(scenario, null)).toEqual({ scenario });
      for (const need of DEMO_NEEDS) {
        expect(demoFacts(scenario, need)).toEqual({ scenario, need });
        const item = toItem(spec, "demo", demoFacts(scenario, need))!;
        expect(Object.keys(item.facts).sort()).toEqual(["need", "scenario"]);
        expect(item.facts.scenario).toMatchObject({ value: scenario, origin: "demo" });
        expect(item.facts.need).toMatchObject({ value: need, origin: "entered" });
      }
    }
    expect(Object.keys(spec.tools.demo.facts).sort()).toEqual(["need", "scenario"]);
  });
});
