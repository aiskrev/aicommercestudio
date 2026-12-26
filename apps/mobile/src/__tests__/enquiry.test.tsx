import * as Clipboard from "expo-clipboard";
import { screen, within } from "expo-router/testing-library";
import { Alert, Share } from "react-native";

import { CRITERIA, type Ratings } from "@/core/generated/finder";
import { includedFacts, toBriefPayload, withAmounts, withFact, withItem } from "@/core/generated/project-brief";
import { READINESS_QUESTION_ORDER } from "@/core/generated/readiness";
import { parseSolutionCode } from "@/core/generated/solution";
import { appConfig } from "@/data/config";
import { briefGroups, briefSpec, toEnquiryBrief } from "@/features/enquiry/brief";
import { type EnquiryTool, currentItem, withAgent } from "@/features/enquiry/facts";
import { buildSections, defaultSelection } from "@/features/export/document";
import { app, fresh, press, restart, start } from "@/test-app";

jest.mock("@/data/open", () => ({ openStore: () => jest.requireActual("@/test-app").app.store, deleteLocalDatabase: jest.fn() }));

const SECRET = "ТАЙНО ИМЕ";
const ratings = (level: number) => Object.fromEntries(CRITERIA.map((c) => [c, level])) as Ratings;
const DRAFTS: Record<EnquiryTool, unknown> = {
  roi: {
    description: SECRET,
    values: { volume: "400", minutes: "12", hourlyCost: "18", coverage: "70", timeReduction: "60", reviewMinutes: "1", exceptionRate: "5", implementationCost: "3000", runCost: "60", maintenanceCost: "90", horizon: "12", realization: "50" },
    origin: { implementationCost: "team", runCost: "team" },
  },
  finder: { processes: [{ name: `${SECRET} 1`, area: "finance", ratings: ratings(3) }, { name: `${SECRET} 2`, area: "sales", ratings: ratings(2) }] },
  team: {
    context: { industry: "ecommerce", size: "s1_10", leadDepartment: "support", challenge: "slow_response", volume: "v100_1k" },
    departments: ["support"], chosen: ["customer_support"], agents: {}, deployment: "managed_cloud", operations: "shared",
    costs: { implementationCost: 5000, runCost: 60, maintenanceCost: 90, monthlyTotal: 450, version: "v1" },
  },
  readiness: { answers: Object.fromEntries(READINESS_QUESTION_ORDER.map((q) => [q, 2])) },
  solution: { step: 0, config: parseSolutionCode("2.faster_response.support_resolution.023.35.personal.before_external.managed_cloud.01") },
};
const TOOLS = Object.keys(DRAFTS) as EnquiryTool[];
const values = (tool: EnquiryTool, draft: unknown = DRAFTS[tool]) => Object.fromEntries(Object.entries(currentItem(tool, draft)!.facts).map(([key, fact]) => [key, fact.value]));

beforeEach(() => {
  fresh();
  appConfig.projectBrief = true;
  global.fetch = jest.fn(() => Promise.reject(new TypeError("offline"))) as never;
  (Clipboard.setStringAsync as jest.Mock).mockClear();
});
afterEach(() => {
  expect(global.fetch).not.toHaveBeenCalled();
});

function project(tools: EnquiryTool[] = TOOLS) {
  const id = app.store.create("automation", "Проект за преглед");
  for (const tool of tools) app.store.saveDraft(id, tool, DRAFTS[tool]);
  return id;
}
function withResults(tools: EnquiryTool[]) {
  const id = project(tools);
  app.store.saveDraft(id, "enquiry", tools.reduce((brief, tool) => withItem(brief, currentItem(tool, DRAFTS[tool])!), toEnquiryBrief(undefined)));
  return id;
}
const saved = (id: string) => toEnquiryBrief(app.store.records(id).enquiry);

describe("what a tool may add", () => {
  test.each(TOOLS)("%s gives only known facts of the contract, without names or descriptions", (tool) => {
    const item = currentItem(tool, DRAFTS[tool])!;
    expect(item.version).toBe(briefSpec.tools[tool].version);
    expect(Object.keys(item.facts).length).toBeGreaterThan(2);
    for (const key of Object.keys(item.facts)) expect(briefSpec.tools[tool].facts).toHaveProperty(key);
    expect(JSON.stringify(item)).not.toContain(SECRET);
  });
  test.each(TOOLS)("%s gives nothing while its form is not complete", (tool) => {
    expect(currentItem(tool, undefined)).toBeNull();
    expect(currentItem(tool, {})).toBeNull();
  });
  test("ROI: the hourly rate waits for the user, costs from the AI team are marked as estimates", () => {
    const { facts } = currentItem("roi", DRAFTS.roi)!;
    expect(facts.hourly_cost).toMatchObject({ value: 18, off: true });
    expect([facts.implementation_cost.origin, facts.run_cost.origin, facts.maintenance_cost.origin]).toEqual(["estimate", "estimate", "entered"]);
  });
  test("process analysis: the first of the ranking and the number of processes", () => {
    expect(values("finder")).toMatchObject({ area: "finance", processes: 2 });
  });
  test("AI team: the monthly amount only when the server gave a total", () => {
    expect(values("team")).toMatchObject({ one_time_expected: 5000, monthly_expected: 450 });
    const { monthlyTotal: _, ...costs } = (DRAFTS.team as { costs: Record<string, unknown> }).costs;
    expect(values("team", { ...(DRAFTS.team as object), costs })).not.toHaveProperty("monthly_expected");
    expect(values("team", { ...(DRAFTS.team as object), costs: undefined })).not.toHaveProperty("one_time_expected");
  });
  test("agents are collected one by one and never twice", () => {
    const brief = ["customer_support", "knowledge_assistant", "customer_support"].reduce(withAgent, toEnquiryBrief(undefined));
    expect(brief.items).toHaveLength(1);
    expect(brief.items[0].facts.agents.value).toEqual(["customer_support", "knowledge_assistant"]);
  });
  test("a damaged or foreign record opens as an empty summary", () => {
    const record = (draft: unknown) => ({ tool: "enquiry" as const, draft, inputs: null, result: null, modelVersion: null, savedAt: null });
    for (const draft of [null, "x", 5, [], { items: "x" }, { items: [null, { tool: "unknown", version: "1", facts: {} }], goal: "none" }]) expect(briefGroups(toEnquiryBrief(record(draft) as never), "bg")).toEqual([]);
  });
});

describe("texts", () => {
  test.each(["bg", "en"] as const)("every included line is readable in %s", (locale) => {
    const brief = TOOLS.reduce((b, tool) => withItem(b, currentItem(tool, DRAFTS[tool])!), toEnquiryBrief(undefined));
    const groups = briefGroups({ ...brief, goal: Object.keys(briefSpec.goals)[0], questions: Object.keys(briefSpec.questions).slice(0, 2) }, locale);
    expect(groups.map((g) => g.key)).toEqual(["choices", ...brief.items.map((i) => i.tool)]);
    for (const line of groups.flatMap((g) => g.lines)) expect(`${line.label}: ${line.value}`).not.toMatch(/undefined|null|NaN|\[object|^:|: $/);
  });
  test("the lines, the payload and the document hold the same facts", () => {
    const id = withResults(["roi", "readiness"]);
    const brief = withFact(saved(id), "roi", "volume", false);
    app.store.saveDraft(id, "enquiry", brief);
    const payload = toBriefPayload(brief, briefSpec, "bg")!;
    expect(briefGroups(brief, "bg").map((g) => g.lines.map((l) => l.key))).toEqual(payload.items.map((i) => i.facts.map((f) => f.key)));
    expect(payload.items[0].facts.map((f) => f.key)).not.toContain("volume");
    const sections = buildSections(app.store.get(id)!, app.store.records(id), "bg");
    const lines = sections.find((s) => s.key === "enquiry")!.blocks.flatMap((b) => (b.type === "list" ? b.items : []));
    expect(lines).toHaveLength(payload.items.flatMap((i) => i.facts).length);
    expect(defaultSelection(sections)).not.toContain("enquiry");
  });
  test("without the amounts no amount of money is left", () => {
    const id = withResults(TOOLS);
    const included = withAmounts(saved(id), briefSpec, false).items.flatMap((item) => includedFacts(item).map(([key]) => briefSpec.tools[item.tool].facts[key]));
    expect(included.length).toBeGreaterThan(5);
    expect(included.filter((rule) => rule.money)).toEqual([]);
  });
});

test("a result is added from its tool, says so, and offers an update after a change", async () => {
  const id = project(["readiness"]);
  app.store.saveResult(id, "readiness", { draft: DRAFTS.readiness, inputs: (DRAFTS.readiness as { answers: unknown }).answers, result: {}, modelVersion: "x" });
  await start(`/project/${id}/readiness`);
  await press("enquiry-add-result");
  expect(within(screen.getByTestId("enquiry-add")).getByText(/Нищо не е изпратено/)).toBeTruthy();
  expect(screen.queryByTestId("enquiry-add-result")).toBeNull();
  const first = saved(id).items[0];
  await screen.unmount();
  app.store.saveDraft(id, "enquiry", { ...saved(id), items: [{ ...first, facts: { ...first.facts, overall: { ...first.facts.overall, value: 1 } } }] });
  await start(`/project/${id}/enquiry`);
  await press("enquiry-update-readiness");
  expect(saved(id).items[0]).toEqual(first);
  expect(screen.queryByTestId("enquiry-update-readiness")).toBeNull();
});

test("the review works without a connection and keeps every choice after a restart", async () => {
  const id = withResults(["roi", "team"]);
  await start(`/project/${id}`);
  await press("open-enquiry");
  await press("fact-roi-volume");
  await press("enquiry-goal-open");
  await press("enquiry-goal-stop_manual_entry");
  await press("enquiry-amounts");
  await restart(`/project/${id}/enquiry`);
  expect(screen.getByTestId("fact-roi-volume")).not.toBeChecked();
  expect(screen.getByTestId("fact-roi-net_monthly")).not.toBeChecked();
  expect(screen.getByTestId("fact-roi-minutes")).toBeChecked();
  expect(saved(id).goal).toBe("stop_manual_entry");
  await press("enquiry-amounts");
  expect(screen.getByTestId("fact-roi-net_monthly")).toBeChecked();
  await press("enquiry-remove-team");
  expect(saved(id).items.map((i) => i.tool)).toEqual(["roi"]);
});

test("copying and sharing hold only the included lines and happen only on a tap", async () => {
  const share = jest.spyOn(Share, "share").mockResolvedValue({ action: "dismissedAction" } as never);
  const id = withResults(["roi", "finder"]);
  app.store.saveNotes(id, SECRET);
  await start(`/project/${id}/enquiry`);
  expect(share).not.toHaveBeenCalled();
  expect(Clipboard.setStringAsync).not.toHaveBeenCalled();
  await press("fact-roi-minutes");
  await press("enquiry-copy");
  const text = String((Clipboard.setStringAsync as jest.Mock).mock.calls[0][0]);
  expect(text).toContain(briefSpec.tools.roi.facts.volume.label.bg);
  expect(text).not.toContain(briefSpec.tools.roi.facts.minutes.label.bg);
  expect(text).not.toContain(briefSpec.tools.roi.facts.hourly_cost.label.bg);
  expect(text).not.toContain(SECRET);
  const before = saved(id);
  await press("enquiry-share");
  expect(share).toHaveBeenCalledTimes(1);
  expect(share.mock.calls[0][0]).toMatchObject({ message: text });
  expect(saved(id)).toEqual(before);
  share.mockRejectedValueOnce(new Error("no app"));
  await press("enquiry-share");
  expect(await screen.findByText(/Споделянето не е достъпно/, { includeHiddenElements: true })).toBeTruthy();
  share.mockRestore();
});

test("clearing asks first and leaves the calculations", async () => {
  const id = withResults(["roi"]);
  const alert = jest.spyOn(Alert, "alert").mockImplementationOnce(() => undefined).mockImplementationOnce((_t, _m, buttons) => buttons?.[1].onPress?.());
  await start(`/project/${id}/enquiry`);
  await press("enquiry-clear");
  expect(saved(id).items).toHaveLength(1);
  await press("enquiry-clear");
  expect(saved(id).items).toHaveLength(0);
  expect(app.store.records(id).roi?.draft).toEqual(DRAFTS.roi);
  expect(await screen.findByTestId("enquiry-to-results")).toBeTruthy();
  alert.mockRestore();
});

test("an agent from the library goes to the chosen project", async () => {
  const id = project([]);
  await start("/agents/customer_support");
  await press("agent-to-enquiry");
  await press("pick-project");
  expect(saved(id).items[0]).toMatchObject({ tool: "agents", facts: { agents: { value: ["customer_support"] } } });
});

test("a copy of the project has its own summary", () => {
  const id = withResults(["roi"]);
  const copy = app.store.duplicate(id, "Копие")!;
  app.store.saveDraft(copy, "enquiry", { constraints: [], questions: [], items: [] });
  expect(saved(id).items).toHaveLength(1);
});

test("switched off, the summary has no button, no link and no page", async () => {
  appConfig.projectBrief = false;
  const id = withResults(TOOLS);
  await start(`/project/${id}`);
  expect(screen.queryByTestId("open-enquiry")).toBeNull();
  await restart(`/project/${id}/enquiry`);
  expect(screen.queryByTestId("enquiry")).toBeNull();
  await restart(`/project/${id}/roi`);
  expect(screen.queryByTestId("enquiry-add")).toBeNull();
  await restart("/agents/customer_support");
  expect(screen.queryByTestId("agent-to-enquiry")).toBeNull();
  await restart("/privacy");
  expect(screen.queryByTestId("privacy-brief")).toBeNull();
  expect(buildSections(app.store.get(id)!, app.store.records(id), "bg").map((s) => s.key)).not.toContain("enquiry");
});
