import { act, cleanup, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ConfiguratorEntry, resetConfiguratorEnabledCache } from "@/components/configurator/ConfiguratorEntry";
import { FlaggedLink } from "@/components/home/FlaggedLink";
import { SwitchesProvider } from "@/lib/server-switches";
import { NO_FLAGS } from "@/lib/site-flags";
import { resetSiteFlags } from "@/lib/use-site-flags";

const page = (on: boolean) => (
  <SwitchesProvider flags={{ ...NO_FLAGS, ownProjects: on }} configurator={on}>
    <ConfiguratorEntry href="/bg/konfigurator" label="Конфигурирайте" />
    <FlaggedLink flag="ownProjects" href="/bg/proekti" label="Собствени проекти" />
  </SwitchesProvider>
);
const answer = (on: boolean | "broken") =>
  vi.stubGlobal("fetch", vi.fn(async () => (on === "broken" ? new Response("", { status: 503 }) : new Response(JSON.stringify({ enabled: on, ownProjects: on })))));

beforeEach(() => {
  resetConfiguratorEnabledCache();
  resetSiteFlags();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the switches the server knew", () => {
  it("are in the HTML, so nothing appears later", () => {
    expect(renderToString(page(true))).toContain("/bg/konfigurator");
    expect(renderToString(page(true))).toContain("/bg/proekti");
    expect(renderToString(page(false))).toBe("");
  });

  it("stay as they were while the endpoints do not answer", async () => {
    answer("broken");
    await act(async () => void render(page(true)));
    expect(screen.getAllByRole("link")).toHaveLength(2);
  });

  it.each([true, false])("give way to the answer of the endpoints: %s", async (on) => {
    answer(on);
    await act(async () => void render(page(!on)));
    expect(screen.queryAllByRole("link")).toHaveLength(on ? 2 : 0);
  });
});
