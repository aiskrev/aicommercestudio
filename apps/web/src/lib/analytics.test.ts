import { describe, expect, it, vi } from "vitest";

import dictionary from "@/lib/analytics-events.json";
import { FUNNEL_EVENTS, eventLabel, registerAnalyticsSink, sanitizeToolEvent, trackFunnelChoice, trackFunnelEvent, trackToolEvent, type ToolEvent } from "@/lib/analytics";
import briefSpec from "@/lib/project-brief-spec.json";
import { parseFlagOverrides, isFlagEnabled } from "@/lib/feature-flags";
import { isToolAvailable, TOOLS, toolHrefs } from "@/lib/tools";

describe("tool analytics", () => {
  it("keeps only allow-listed, non-personal fields", () => {
    const dirty = {
      name: "step_completed",
      tool: "readiness",
      locale: "bg",
      step: 2,
      totalSteps: 5,
      result: "developing",
      format: "text",
      email: "someone@example.com",
      answer: "Разпръснати в имейли",
    } as unknown as ToolEvent & Record<string, unknown>;
    expect(sanitizeToolEvent(dirty)).toEqual({
      name: "step_completed",
      tool: "readiness",
      locale: "bg",
      step: 2,
      totalSteps: 5,
      result: "developing",
      format: "text",
    });
  });

  it("drops free text disguised as a result or format", () => {
    const event = sanitizeToolEvent({ name: "tool_completed", tool: "readiness", locale: "en", result: "John Smith", format: "csv" } as never);
    expect(event).toEqual({ name: "tool_completed", tool: "readiness", locale: "en" });
  });

  it("delivers events to registered sinks and as a DOM event, without network", () => {
    const sink = vi.fn();
    const dom = vi.fn();
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    window.addEventListener("acs:analytics", dom);
    const unregister = registerAnalyticsSink(sink);
    trackToolEvent({ name: "tool_opened", tool: "advisor", locale: "en" });
    unregister();
    window.removeEventListener("acs:analytics", dom);
    expect(sink).toHaveBeenCalledWith({ name: "tool_opened", tool: "advisor", locale: "en" });
    expect(dom).toHaveBeenCalledTimes(1);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});

describe("event dictionary", () => {
  it("lists exactly the tools of the registry and says when each event happens", () => {
    expect([...dictionary.tools].sort()).toEqual(TOOLS.map((tool) => tool.key).sort());
    for (const rule of Object.values(dictionary.funnel_events)) expect(rule.when).toMatch(/\S/);
    expect(Object.keys(briefSpec.tools).filter((tool) => tool !== "service_questions").sort()).toEqual([...dictionary.funnel_events.brief_updated.values].sort());
  });

  it("sends a category only from the closed list of its event", () => {
    const sink = vi.fn();
    const unregister = registerAnalyticsSink(sink);
    trackFunnelChoice("goal_selected", "bg", "new_site");
    trackFunnelChoice("goal_selected", "bg", "Мария");
    trackFunnelEvent("goal_selected", "bg");
    trackFunnelChoice("contact_started", "bg", "someone@example.com");
    trackFunnelEvent("contact_started", "bg");
    unregister();
    expect(sink.mock.calls.map(([event]) => eventLabel(event))).toEqual(["funnel:goal_selected=new_site", "funnel:contact_started"]);
  });
});

describe("feature flags and tool registry", () => {
  it("parses on/off overrides and ignores unknown flags", () => {
    expect(parseFlagOverrides("tool_team=on, tool_readiness=off,unknown=on,tool_roi")).toEqual({ tool_team: true, tool_readiness: false });
    expect(isFlagEnabled("tool_readiness", {})).toBe(true);
    expect(isFlagEnabled("tool_readiness", { tool_readiness: false })).toBe(false);
  });

  it("never makes a planned tool available, and a flag turned off hides a live tool", () => {
    const previous = process.env.TOOL_FLAGS;
    try {
      process.env.TOOL_FLAGS = TOOLS.map((t) => `${t.flag}=on`).join(",");
      expect(TOOLS.filter((t) => t.status === "planned").some(isToolAvailable)).toBe(false);
      process.env.TOOL_FLAGS =
        "tool_readiness=off,tool_team=off,tool_roi=off,tool_finder=off,tool_solution=off,tool_agents=off,tool_cloud=off,tool_devops=off,tool_observability=off," +
        "tool_ecommerce=off,tool_data_integration=off,tool_ai_governance=off,tool_ai_ops=off,tool_finops=off";
      expect(Object.keys(toolHrefs("en"))).toEqual(["advisor"]);
    } finally {
      process.env.TOOL_FLAGS = previous;
    }
  });

  it("links available tools with localized URLs", () => {
    expect(toolHrefs("en")).toEqual({
      advisor: "/en/ai-automation-advisor",
      readiness: "/en/tools/ai-readiness",
      team: "/en/tools/ai-team",
      roi: "/en/tools/roi-calculator",
      finder: "/en/tools/automation-finder",
      solution: "/en/tools/solution-builder",
      agents: "/en/ai-agents",
      cloud_maturity: "/en/tools/cloud-platform-maturity",
      devops_maturity: "/en/tools/devops-delivery-maturity",
      observability: "/en/tools/observability-reliability",
      ecommerce_architecture: "/en/tools/ecommerce-architecture",
      data_integration: "/en/tools/data-integration",
      ai_governance: "/en/tools/responsible-ai-governance",
      ai_ops_readiness: "/en/tools/ai-operations-readiness",
      finops: "/en/tools/finops-ai-cost",
    });
    expect(toolHrefs("bg").roi).toBe("/bg/instrumenti/roi-kalkulator");
    expect(toolHrefs("bg").finder).toBe("/bg/instrumenti/avtomatizatsii");
    expect(toolHrefs("bg").readiness).toBe("/bg/instrumenti/ai-gotovnost");
    expect(toolHrefs("bg").team).toBe("/bg/instrumenti/ai-ekip");
    expect(toolHrefs("bg").solution).toBe("/bg/instrumenti/ai-reshenie");
    expect(toolHrefs("bg").agents).toBe("/bg/ai-agenti");
  });
});

describe("funnel events", () => {
  it("are exactly the allowed names, without a registration event (the customer area is never measured)", () => {
    expect([...FUNNEL_EVENTS]).toEqual([
      "goal_selected",
      "guide_completed",
      "care_guide_completed",
      "brief_updated",
      "contact_started",
      "configurator_started",
      "configurator_step_completed",
      "configurator_completed",
      "quote_basket_updated",
      "quote_request_submitted",
      "consultation_requested",
    ]);
    expect(FUNNEL_EVENTS.some((name) => name.includes("account") || name.includes("registration"))).toBe(false);
  });

  it("carry a name, a language and at most a step number, and reach a sink as funnel:<name>", () => {
    const sink = vi.fn();
    const unregister = registerAnalyticsSink(sink);
    trackFunnelEvent("configurator_step_completed", "bg", 2);
    trackFunnelEvent("quote_request_submitted", "en");
    unregister();
    expect(sink.mock.calls.map(([event]) => event)).toEqual([
      { name: "configurator_step_completed", tool: "funnel", locale: "bg", step: 2 },
      { name: "quote_request_submitted", tool: "funnel", locale: "en" },
    ]);
    expect(JSON.stringify(sink.mock.calls)).not.toMatch(/@|\d{6}|token|email|phone/i);
  });

  it("drop a name that is not on the list and any extra field", () => {
    const sink = vi.fn();
    const unregister = registerAnalyticsSink(sink);
    trackFunnelEvent("registration_completed" as never, "bg");
    unregister();
    expect(sink).not.toHaveBeenCalled();
    const clean = sanitizeToolEvent({ name: "quote_basket_updated", tool: "funnel", locale: "bg", email: "a@b.c", result: "free text here" } as never);
    expect(clean).toEqual({ name: "quote_basket_updated", tool: "funnel", locale: "bg" });
    expect(sanitizeToolEvent({ name: "goal_selected", tool: "funnel", locale: "bg", result: "maria" })).toEqual({ name: "goal_selected", tool: "funnel", locale: "bg" });
  });
});
