import { afterEach, describe, expect, it, vi } from "vitest";

import { getContent } from "@/content";
import { toolGuideTexts } from "@/i18n/tool-guide";
import {
  GUIDE_GOALS,
  GUIDE_KNOWN,
  GUIDE_RESULTS,
  type GuideAnswers,
  type GuideGoal,
  MAX_ALTERNATIVES,
  TOOL_RESULTS,
  countTools,
  recommendTool,
} from "@/lib/tool-guide";
import { guideTools } from "@/lib/tool-guide-data";
import { TOOLS, type ToolKey, isToolAvailable } from "@/lib/tools";

const KEYS = TOOLS.map((tool) => tool.key);

/**
 * The decision table, written out by hand. Rows: nothing chosen, then GUIDE_KNOWN; columns: nothing chosen, then
 * GUIDE_RESULTS (direction, money, plan, check). It must be read next to the rules, not copied from their output.
 */
const TABLE: Record<GuideGoal | "none", string> = {
  manual_work: `
    finder  finder  roi     advisor finder
    finder  finder  finder  advisor finder
    advisor advisor roi     advisor finder
    roi     finder  roi     advisor finder
    advisor advisor roi     advisor finder`,
  start_ai: `
    readiness readiness team team     readiness
    readiness readiness team team     readiness
    agents    advisor   roi  team     readiness
    finder    finder    roi  team     readiness
    readiness readiness team solution readiness`,
  control_ai: `
    ai_governance ai_governance finops ai_ops_readiness ai_governance
    ai_governance ai_governance finops ai_ops_readiness ai_governance
    ai_governance ai_governance finops ai_ops_readiness ai_governance
    ai_governance ai_governance finops ai_ops_readiness ai_governance
    ai_governance ai_governance finops ai_ops_readiness ai_governance`,
  shop: `
    ecommerce_architecture ecommerce_architecture ecommerce_architecture ecommerce_architecture ecommerce_architecture
    ecommerce_architecture ecommerce_architecture ecommerce_architecture ecommerce_architecture ecommerce_architecture
    ecommerce_architecture ecommerce_architecture roi                    ecommerce_architecture ecommerce_architecture
    ecommerce_architecture ecommerce_architecture roi                    ecommerce_architecture ecommerce_architecture
    ecommerce_architecture ecommerce_architecture ecommerce_architecture ecommerce_architecture ecommerce_architecture`,
  connect: `
    data_integration data_integration data_integration data_integration data_integration
    data_integration data_integration data_integration data_integration data_integration
    data_integration data_integration data_integration solution         data_integration
    data_integration data_integration roi              data_integration data_integration
    data_integration data_integration data_integration data_integration data_integration`,
  reliability: "observability ".repeat(25),
  releases: "devops_maturity ".repeat(25),
  cloud: "cloud_maturity cloud_maturity finops cloud_maturity cloud_maturity ".repeat(5),
  none: `
    finder    finder    roi    advisor readiness
    finder    finder    finder advisor readiness
    advisor   advisor   roi    advisor readiness
    roi       finder    roi    advisor readiness
    readiness readiness roi    advisor readiness`,
};

const goals = [undefined, ...GUIDE_GOALS];
const known = [undefined, ...GUIDE_KNOWN];
const results = [undefined, ...GUIDE_RESULTS];
const combinations: GuideAnswers[] = goals.flatMap((goal) => known.flatMap((k) => results.map((result) => ({ goal, known: k, result }))));

describe("which tool to start with", () => {
  it("covers all combinations of three questions, each of which can be skipped", () => {
    expect(combinations).toHaveLength(9 * 5 * 5);
    const actual = combinations.map((answers) => `${answers.goal ?? "-"}/${answers.known ?? "-"}/${answers.result ?? "-"}: ${recommendTool(answers, KEYS)!.primary}`);
    const expected = combinations.map((answers) => {
      const cells = TABLE[answers.goal ?? "none"].trim().split(/\s+/);
      expect(cells).toHaveLength(25);
      return `${answers.goal ?? "-"}/${answers.known ?? "-"}/${answers.result ?? "-"}: ${cells[known.indexOf(answers.known) * 5 + results.indexOf(answers.result)]}`;
    });
    expect(actual).toEqual(expected);
  });

  it("can lead to every tool of the site", () => {
    expect([...new Set(combinations.map((answers) => recommendTool(answers, KEYS)!.primary))].sort()).toEqual([...KEYS].sort());
  });

  const registries: [string, ToolKey[]][] = [
    ["every tool", KEYS],
    ...KEYS.map((key): [string, ToolKey[]] => [`all but ${key}`, KEYS.filter((other) => other !== key)]),
    ...KEYS.map((key): [string, ToolKey[]] => [`only ${key}`, [key]]),
    ["every tool twice", [...KEYS, ...KEYS]],
  ];
  it.each(registries)("gives one available tool and at most two others: %s", (_, available) => {
    for (const answers of combinations) {
      const found = recommendTool(answers, available)!;
      const all = [found.primary, ...found.alternatives];
      expect(all.every((key) => available.includes(key))).toBe(true);
      expect(new Set(all).size).toBe(all.length);
      expect(found.alternatives.length).toBeLessThanOrEqual(MAX_ALTERNATIVES);
      expect(recommendTool(answers, available)).toEqual(found);
    }
  });

  it("recommends nothing when there is no tool", () => {
    for (const answers of combinations) expect(recommendTool(answers, [])).toBeNull();
  });

  it("moves on to the next suitable tool when the first is switched off", () => {
    expect(recommendTool({ goal: "releases" }, KEYS.filter((key) => key !== "devops_maturity"))).toMatchObject({ primary: "observability", general: false });
    // None of the tools for this goal is left: a general start, and it says so.
    expect(recommendTool({ goal: "reliability" }, ["agents", "roi"])).toMatchObject({ primary: "roi", general: true });
  });

  it("admits when no tool gives the wanted kind of result", () => {
    expect(recommendTool({ goal: "cloud", result: "money" }, KEYS)).toMatchObject({ primary: "finops", givesResult: false });
    expect(recommendTool({ goal: "manual_work", known: "numbers", result: "money" }, KEYS)).toMatchObject({ primary: "roi", givesResult: true });
    expect(recommendTool({ goal: "cloud" }, KEYS)!.givesResult).toBe(true);
  });

  it("counts different tools, not cards", () => {
    expect(countTools(KEYS)).toBe(KEYS.length);
    expect(countTools([...KEYS, "roi", "advisor", "readiness"])).toBe(KEYS.length);
    expect(countTools([])).toBe(0);
  });
});

describe("texts of the guide", () => {
  it.each(["bg", "en"] as const)("%s: every option and every tool is described", (locale) => {
    const t = toolGuideTexts[locale];
    expect(Object.keys(t.goal.options)).toEqual([...GUIDE_GOALS]);
    expect(Object.keys(t.known.options)).toEqual([...GUIDE_KNOWN]);
    expect(Object.keys(t.result.options)).toEqual([...GUIDE_RESULTS]);
    expect(Object.keys(t.tools).sort()).toEqual([...KEYS].sort());
    expect(Object.keys(TOOL_RESULTS).sort()).toEqual([...KEYS].sort());
    const strings: string[] = [];
    const walk = (value: unknown): void => void (typeof value === "string" ? strings.push(value) : Object.values(value as object).forEach(walk));
    walk(t);
    expect(strings.filter((text) => !text.trim())).toEqual([]);
    // English texts hold no Bulgarian, and Bulgarian ones are not left in English.
    const wrong = locale === "en" ? strings.filter((text) => /[А-я]/.test(text)) : strings.filter((text) => !/[А-я]/.test(text));
    expect(wrong).toEqual([]);
  });

  it("describes both languages with the same placeholders", () => {
    const placeholders = (value: unknown): unknown => (typeof value === "string" ? (value.match(/\{\w+\}/g) ?? []).sort() : Object.fromEntries(Object.entries(value as object).map(([k, v]) => [k, placeholders(v)])));
    expect(placeholders(toolGuideTexts.en)).toEqual(placeholders(toolGuideTexts.bg));
  });
});

describe("tools the guide may use", () => {
  afterEach(() => vi.unstubAllEnvs());

  it.each(["bg", "en"] as const)("%s: the available tools with their own description, address and time", (locale) => {
    const tools = guideTools(locale);
    expect(tools.map((tool) => tool.key)).toEqual(TOOLS.filter(isToolAvailable).map((tool) => tool.key));
    for (const tool of tools) {
      const item = getContent(locale).tools.items.find((entry) => entry.key === tool.key)!;
      expect(tool).toMatchObject({ title: item.title, output: item.output });
      expect(tool.href).toMatch(new RegExp(`^/${locale}/`));
      expect(tool.minutes).toBe(TOOLS.find((entry) => entry.key === tool.key)!.minutes);
    }
  });

  it("leaves out a tool that is switched off in the site settings", () => {
    vi.stubEnv("TOOL_FLAGS", "tool_roi=off,tool_finder=off");
    const keys = guideTools("bg").map((tool) => tool.key);
    expect(keys).toHaveLength(KEYS.length - 2);
    for (const answers of combinations) expect(["roi", "finder"]).not.toContain(recommendTool(answers, keys)!.primary);
    vi.stubEnv("TOOL_FLAGS", TOOLS.map((tool) => `${tool.flag}=off`).join(","));
    expect(guideTools("bg")).toEqual([]);
  });

  it("leaves out a tool without a translation instead of showing an empty card", () => {
    const { items } = getContent("en").tools;
    const index = items.findIndex((item) => item.key === "roi");
    const [removed] = items.splice(index, 1);
    try {
      expect(guideTools("en").map((tool) => tool.key)).not.toContain("roi");
      expect(guideTools("bg").map((tool) => tool.key)).toContain("roi");
      const answers = { goal: "manual_work", known: "numbers", result: "money" } as const;
      expect(recommendTool(answers, guideTools("en").map((tool) => tool.key))!.primary).toBe("finder");
    } finally {
      items.splice(index, 0, removed);
    }
  });
});
