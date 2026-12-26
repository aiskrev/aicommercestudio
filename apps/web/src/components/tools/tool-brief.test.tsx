import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AdvisorTool } from "@/components/advisor/AdvisorTool";
import { AgentLibraryBrowser, type LibraryCard } from "@/components/agents/AgentLibraryBrowser";
import { EngineAssessment } from "@/components/tools/assessment/EngineAssessment";
import { OpportunityFinder } from "@/components/tools/finder/OpportunityFinder";
import { ReadinessAssessment } from "@/components/tools/ReadinessAssessment";
import { SolutionBuilder } from "@/components/tools/solution/SolutionBuilder";
import { AiTeamBuilder } from "@/components/tools/team/AiTeamBuilder";
import { getContent } from "@/content";
import { briefTexts } from "@/i18n/brief";
import { bg as bgDictionary } from "@/i18n/dictionaries/bg";
import { toolBriefTexts } from "@/i18n/tool-brief";
import { LIBRARY, agentText } from "@/lib/agent-library";
import type { AdvisorResponse } from "@/lib/advisor";
import { type TeamConfig, encodeTeam, selectedAgents } from "@/lib/ai-team";
import type { AssessmentDefinitionView, AssessmentResultView } from "@/lib/assessment-api";
import { enginePriorities } from "@/lib/project-brief-adapters";
import { BRIEF_STORAGE_KEY, clearBrief, resetBriefStore } from "@/lib/project-brief-store";
import { EMPTY_SOLUTION, WORKFLOW_DEFAULTS, encodeSolution } from "@/lib/solution";
import { resetSiteFlags } from "@/lib/use-site-flags";
import assessmentResults from "@/test/assessment-results.json";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const bg = getContent("bg");
const t = briefTexts.bg;
const services = {};
type User = ReturnType<typeof userEvent.setup>;
type Stored = { items: { tool: string; facts: Record<string, { value: unknown; origin: string }> }[] } | null;
const storedText = () => window.sessionStorage.getItem(BRIEF_STORAGE_KEY) ?? "";
const facts = (tool: string) => {
  const raw = JSON.parse(storedText() || "null") as { brief?: Stored } & Stored;
  const brief = (raw?.brief ?? raw) as Stored;
  return brief?.items.find((item) => item.tool === tool)?.facts;
};
const add = (user: User, scope: HTMLElement = document.body) => user.click(within(scope).getByRole("button", { name: t.add }));

beforeEach(async () => {
  window.sessionStorage.clear();
  resetBriefStore();
  await clearBrief();
  resetSiteFlags({ projectBrief: true });
  window.HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const readiness = () =>
  render(<ReadinessAssessment content={bg.readinessTool} ui={bg.tools.ui} services={services} contactHref="/bg/contact" privacyHref="/bg/privacy" locale="bg" />);

describe("add to enquiry in the tools", () => {
  it("draws nothing while the brief is switched off", () => {
    resetSiteFlags({ projectBrief: false });
    window.history.replaceState(null, "", "/?r=b444444444444");
    readiness();
    expect(screen.queryByTestId("add-to-brief")).toBeNull();
    expect(screen.getByTestId("readiness-result")).toBeInTheDocument();
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toContain("/bg/contact");
  });

  it("readiness: adds the level and leaves the answers and the contact path alone", async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, "", "/?r=b444444444444");
    readiness();
    await add(user);
    await waitFor(() => expect(facts("readiness")?.overall.value).toBe(100));
    expect(facts("readiness")?.band.value).toBe("scaling");
    expect(screen.getByText(t.added)).toBeInTheDocument();
    expect(storedText()).not.toContain("444444");
    expect(screen.getAllByRole("link").some((link) => link.getAttribute("href")?.includes("/contact"))).toBe(true);
  });

  it("team: adds the agents and never the typed department name", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({}, { status: 500 })));
    const config: TeamConfig = {
      context: { industry: "saas", size: "s51_250", leadDepartment: "sales", challenge: "lead_followup", volume: "v1k_10k" },
      departments: ["sales"],
      chosen: ["lead_qualification", "scheduling"],
      agents: {},
      deployment: "customer_cloud",
      operations: "internal",
    };
    const user = userEvent.setup();
    window.history.replaceState(null, "", `/?t=${encodeTeam(config)}`);
    render(<AiTeamBuilder content={bg.teamTool} ui={bg.tools.ui} services={services} contactHref="/bg/contact" privacyHref="/bg/privacy" locale="bg" />);
    await screen.findByTestId("team-result");
    await add(user);
    await waitFor(() => expect(facts("team")?.agents.value).toEqual(selectedAgents(config)));
    expect(facts("team")?.deployment.value).toBe("customer_cloud");
    // The prices could not be loaded, so the brief says nothing about them.
    expect(facts("team")).not.toHaveProperty("one_time_expected");
  });

  it("solution: adds the design", async () => {
    const user = userEvent.setup();
    const code = encodeSolution({ ...EMPTY_SOLUTION, objective: "reduce_handling_time", workflow: "document_intake", ...WORKFLOW_DEFAULTS.document_intake, sensitivity: "internal", approval: "sample_review", deployment: "managed_cloud" });
    window.history.replaceState(null, "", `/?s=${code}`);
    render(
      <SolutionBuilder content={bg.solutionTool} team={bg.teamTool} library={bg.agentLibrary} ui={bg.tools.ui} services={services} contactHref="/bg/contact" privacyHref="/bg/privacy" libraryHref="/bg/ai-agents" locale="bg" />,
    );
    await add(user, screen.getByTestId("solution-result"));
    await waitFor(() => expect(facts("solution")?.workflow.value).toBe("document_intake"));
    expect(facts("solution")?.sensitivity.value).toBe("internal");
  });

  it("finder: adds the chosen process without its name", async () => {
    const user = userEvent.setup();
    const finder = bg.finderTool;
    render(
      <OpportunityFinder
        content={finder}
        ui={bg.tools.ui}
        locale="bg"
        areaNames={Object.fromEntries(Object.entries(bg.teamTool.departments.options).map(([k, v]) => [k, v.title])) as never}
        agentNames={Object.fromEntries(Object.entries(bg.teamTool.agents).map(([k, v]) => [k, v.name])) as never}
        contactHref="/bg/contact"
        services={services}
      />,
    );
    const rate = async (levels: number[]) => {
      const groups = screen.getAllByRole("group");
      for (let i = 0; i < groups.length; i++) await user.click(within(groups[i]).getAllByRole("radio")[levels[i]]);
    };
    const next = () => user.click(screen.getByRole("button", { name: bg.tools.ui.next }));
    const names = () => screen.getAllByRole("textbox");
    await user.type(names()[0], "Отчет за Мария");
    await user.click(screen.getByRole("button", { name: finder.processes.add }));
    await user.type(names()[1], "Фактури на Тайна ООД");
    await user.selectOptions(screen.getAllByLabelText(finder.processes.areaLabel)[1], "finance");
    await next();
    await rate([1, 2, 1, 1, 1, 3, 4, 2, 3, 4]);
    await next();
    await rate([4, 4, 3, 2, 2, 1, 2, 3, 2, 2]);
    await user.click(screen.getByRole("button", { name: bg.tools.ui.finish }));

    const panel = await screen.findByTestId("finder-to-brief");
    await add(user, panel);
    await waitFor(() => expect(facts("finder")?.area.value).toBe("finance"));
    expect(facts("finder")?.processes.value).toBe(2);
    // The other process can be chosen instead; its name is shown here and stored nowhere.
    await user.selectOptions(within(panel).getByLabelText(toolBriefTexts.bg.process.label), "2. Отчет за Мария");
    await user.click(within(panel).getByRole("button", { name: t.update }));
    await waitFor(() => expect(facts("finder")?.category.value).toBe("not_ready"));
    expect(storedText()).not.toMatch(/Мария|Тайна/);
  });

  it("assessment: adds the level and only the priorities that stayed ticked", async () => {
    const result = (assessmentResults as unknown as Record<string, AssessmentResultView>).finops;
    const definition: AssessmentDefinitionView = {
      key: "finops",
      version: result.definition_version,
      locale: "bg",
      title: result.title,
      intro: "",
      disclaimer: "",
      dimensions: [{ key: "visibility", title: "Видимост", description: "" }],
      questions: [{ key: "q1", type: "boolean", dimension: "visibility", required: true, text: "Имате ли бюджет?", help: null, unit: null, evidence: "practice" }],
    } as unknown as AssessmentDefinitionView;
    vi.stubGlobal("fetch", vi.fn(async (url: string) => Response.json(String(url).includes("/score") ? result : definition)));
    const user = userEvent.setup();
    render(
      <EngineAssessment
        assessment="finops"
        tool="finops"
        content={bg.engineeringTool}
        locale="bg"
        domainLinks={{}}
        contactHref="/bg/contact"
        privacyHref="/bg/privacy"
        retentionDays={90}
        basis={bg.tools.ui.basis}
        workshops={[]}
      />,
    );
    await user.click(await screen.findByRole("radio", { name: bg.engineeringTool.wizard.yes }));
    await user.click(screen.getByRole("button", { name: bg.engineeringTool.wizard.finish }));
    const panel = await screen.findByTestId("engine-to-brief");
    const priorities = enginePriorities(result);
    const boxes = within(within(panel).getByRole("group", { name: toolBriefTexts.bg.priorities.legend })).getAllByRole("checkbox");
    expect(boxes).toHaveLength(priorities.length);
    await user.click(boxes[0]);
    await add(user, panel);
    await waitFor(() => expect(facts("finops")?.priorities.value).toEqual(priorities.slice(1).map((finding) => finding.key)));
    expect(facts("finops")?.band.value).toBe(result.band.key);
    expect(storedText()).not.toContain("Имате ли бюджет");
  });

  it("advisor: adds the choices and the counts, not the description", async () => {
    const response = {
      assessment_id: null,
      reference: null,
      mode: "demo",
      provider: "test",
      model: "test",
      disclaimer: "Демонстрация.",
      notices: [],
      stored: false,
      expires_at: null,
      created_at: "2026-10-23T10:00:00Z",
      assessment: {
        problem_summary: "Мария преписва поръчки.",
        opportunities: [{ title: "Товарителници за Мария", description: "Описание.", approach: "integration", priority: "high" }],
        proposed_workflow: [{ title: "Нова поръчка", description: "Описание.", actor: "system", requires_human_approval: false }],
        integrations: [],
        human_approvals: [{ decision: "Отказ на поръчка", reason: "Засяга клиента." }],
        data_protection: [],
        risks: [],
        complexity: { level: "high", rationale: "Обяснение." },
        phases: [],
        clarification_questions: [],
        next_steps: [],
      },
    } as AdvisorResponse;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url === "/api/public/form-token") return Response.json({ token: "tok-1" });
        if (url === "/api/public/advisor/status") return Response.json({ mode: "demo", disclaimer: "", retention_days: 30 });
        return init?.method === "POST" ? Response.json(response, { status: 201 }) : Response.json({});
      }),
    );
    const user = userEvent.setup();
    const advisor = bg.advisor;
    render(
      <AdvisorTool
        content={advisor}
        retentionDays={30}
        locale="bg"
        contact={{
          labels: bgDictionary.form,
          messages: bgDictionary.validation,
          inquiry: bgDictionary.inquiry,
          aiLabels: bgDictionary.aiManagedForm,
          services: [{ value: "automation", label: "Автоматизация" }],
          privacyHref: "/bg/privacy",
          nextSteps: [],
          locale: "bg",
        }}
      />,
    );
    await user.selectOptions(screen.getByLabelText(/Вид бизнес/), "online_store");
    await user.click(screen.getByRole("button", { name: advisor.form.descriptionExample }));
    await user.selectOptions(screen.getByLabelText(/Приблизителен обем/), "500_2000");
    await user.selectOptions(screen.getByLabelText(/Размер на екипа/), "2_5");
    await user.click(screen.getByRole("checkbox", { name: "WooCommerce" }));
    await user.click(screen.getByRole("button", { name: advisor.form.submit }));
    await user.click(await screen.findByRole("button", { name: t.add }));
    await waitFor(() => expect(facts("advisor")?.complexity).toEqual({ value: "high", origin: "demo" }));
    expect(facts("advisor")?.approval_points).toEqual({ value: 1, origin: "demo" });
    expect(storedText()).not.toMatch(/Мария|Отказ/);
    // The existing consultation path stays.
    expect(screen.getByRole("button", { name: advisor.result.consultButton })).toBeInTheDocument();
  });

  it("agent library: collects several agents, one card at a time", async () => {
    const user = userEvent.setup();
    const cards: LibraryCard[] = LIBRARY.map((entry) => ({
      key: entry.key,
      href: `/bg/ai-agenti/${entry.key}`,
      name: agentText(bg, entry.key).name,
      short: agentText(bg, entry.key).short,
      purpose: agentText(bg, entry.key).purpose,
      departments: [],
      approval: "",
      complexityLabel: "",
    }));
    render(
      <AgentLibraryBrowser
        locale="bg"
        content={bg.agentLibrary}
        cards={cards}
        departmentNames={Object.fromEntries(Object.entries(bg.teamTool.departments.options).map(([k, v]) => [k, v.title])) as never}
        complexityNames={bg.teamTool.complexity}
        complexityLabel={bg.agentLibrary.filters.complexity}
      />,
    );
    const [first, second] = LIBRARY;
    const group = (key: (typeof LIBRARY)[number]["key"]) => screen.getByRole("group", { name: agentText(bg, key).name });
    await user.click(within(group(first.key)).getByRole("button", { name: t.addAgent }));
    await user.click(within(group(second.key)).getByRole("button", { name: t.addAgent }));
    await waitFor(() => expect(facts("agents")?.agents.value).toEqual([first.key, second.key]));
    expect(within(group(first.key)).queryByRole("button")).toBeNull();
    // The card itself still leads to the page of the agent.
    expect(screen.getByRole("link", { name: agentText(bg, first.key).name })).toHaveAttribute("href", `/bg/ai-agenti/${first.key}`);
  });
});
