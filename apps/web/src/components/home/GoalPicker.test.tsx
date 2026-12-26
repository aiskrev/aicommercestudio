import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetConfiguratorEnabledCache } from "@/components/configurator/ConfiguratorEntry";
import { forgetGoal, GoalPicker } from "@/components/home/GoalPicker";
import type { Locale } from "@/i18n/config";
import { goalTexts } from "@/i18n/goals";
import { registerAnalyticsSink } from "@/lib/analytics";
import { goalLinks } from "@/lib/goal-links";
import { GOAL_KEYS } from "@/lib/goals";

const fetchMock = vi.fn();
const answerWith = (enabled: boolean) => fetchMock.mockImplementation(async () => new Response(JSON.stringify({ enabled }), { status: 200 }));

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  answerWith(false);
  resetConfiguratorEnabledCache();
  forgetGoal();
});
afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

const picker = (locale: Locale = "bg") => <GoalPicker locale={locale} text={goalTexts[locale]} links={goalLinks(locale)} unsureHref="/bg/instrumenti#koi-instrument" />;

describe("GoalPicker", () => {
  it("starts without a choice: six goals, a hint, the way out and no dialog", async () => {
    render(picker());
    expect(within(screen.getByRole("group", { name: goalTexts.bg.question })).getAllByRole("radio")).toHaveLength(6);
    for (const radio of screen.getAllByRole("radio")) expect(radio).not.toBeChecked();
    expect(screen.getByText(goalTexts.bg.hint)).toBeInTheDocument();
    expect(screen.queryByTestId("goal-answer")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/bg/instrumenti#koi-instrument"]);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  });

  it.each(GOAL_KEYS)("%s: one choice shows one best action and one alternative, both links", async (goal) => {
    const user = userEvent.setup();
    render(picker("en"));
    await user.click(screen.getByRole("radio", { name: goalTexts.en.goals[goal] }));
    const answer = screen.getByTestId("goal-answer");
    expect(answer).toHaveAttribute("data-goal", goal);
    const links = within(answer).getAllByRole("link");
    expect(links).toHaveLength(2);
    expect(links[0]).toBe(screen.getByTestId("goal-best"));
    expect(links[1]).toBe(screen.getByTestId("goal-alternative"));
    for (const link of links) expect(link.getAttribute("href")).toMatch(/^\/en\//);
    expect(screen.getByRole("status")).toHaveTextContent(links[0].textContent!);
  });

  it("works with the keyboard alone: Tab to the goals, arrows to choose, Tab to the best action", async () => {
    const user = userEvent.setup();
    render(picker());
    await user.tab();
    expect(screen.getByTestId("goal-new_site")).toHaveFocus();
    await user.keyboard("[ArrowDown][ArrowDown]");
    expect(screen.getByTestId("goal-stop_manual_transfer")).toBeChecked();
    await user.tab();
    expect(screen.getByTestId("goal-best")).toHaveFocus();
    expect(screen.getByTestId("goal-best")).toHaveAttribute("href", "/bg/instrumenti/roi-kalkulator");
    await user.tab();
    expect(screen.getByTestId("goal-alternative")).toHaveFocus();
  });

  it("links to the configurator only while it is on", async () => {
    const user = userEvent.setup();
    const { unmount } = render(picker());
    await user.click(screen.getByTestId("goal-new_site"));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(screen.getByTestId("goal-alternative")).toHaveAttribute("href", "/bg/proektni-paketi");
    expect(document.querySelector('a[href*="konfigurator"]')).toBeNull();
    unmount();

    resetConfiguratorEnabledCache();
    answerWith(true);
    render(picker());
    await waitFor(() => expect(screen.getByTestId("goal-alternative")).toHaveAttribute("href", "/bg/konfigurator"));
  });

  it("reports the chosen goal once, by its key and never by its text", async () => {
    const events: Record<string, unknown>[] = [];
    const remove = registerAnalyticsSink((event) => events.push({ ...event }));
    render(picker());
    await userEvent.click(screen.getByTestId("goal-support"));
    await userEvent.click(screen.getByTestId("goal-support"));
    remove();
    expect(events).toEqual([expect.objectContaining({ name: "goal_selected", result: "support" })]);
  });

  it("keeps the choice when the visitor comes back, without storing it", async () => {
    const user = userEvent.setup();
    const { unmount } = render(picker());
    await user.click(screen.getByTestId("goal-support"));
    unmount();
    render(picker());
    expect(screen.getByTestId("goal-support")).toBeChecked();
    expect(screen.getByTestId("goal-answer")).toHaveAttribute("data-goal", "support");
    expect(window.localStorage.length + window.sessionStorage.length).toBe(0);
    expect(window.location.href).not.toContain("support");
  });

  it("keeps a goal chosen before the page became interactive", async () => {
    const container = document.createElement("div");
    document.body.append(container);
    container.innerHTML = renderToString(picker());
    container.querySelector<HTMLInputElement>('input[value="connect_systems"]')!.checked = true;
    let root: ReturnType<typeof hydrateRoot>;
    await act(async () => {
      root = hydrateRoot(container, picker());
    });
    expect(container.querySelector('[data-testid="goal-answer"]')).toHaveAttribute("data-goal", "connect_systems");
    await act(async () => root.unmount());
    container.remove();
  });
});
