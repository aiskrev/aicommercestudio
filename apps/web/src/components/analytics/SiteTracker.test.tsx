import { act, cleanup, render } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { trackFunnelChoice } from "@/lib/analytics";

import { SiteTracker } from "./SiteTracker";

let pathname = "/bg";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

const refuse = (on: boolean) => Object.defineProperty(navigator, "globalPrivacyControl", { value: on, configurable: true });
const sent = () => vi.mocked(fetch).mock.calls.flatMap(([, init]) => (JSON.parse(String(init?.body)) as { events: { type: string; path: string; label?: string }[] }).events);
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
function open(path: string) {
  pathname = path;
  window.history.pushState(null, "", path);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ enabled: true }))));
  refuse(false);
  open("/bg");
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("SiteTracker", () => {
  it("counts one view although React renders twice, and a new one after Back", async () => {
    const tree = () => <StrictMode><SiteTracker locale="bg" /></StrictMode>;
    const { rerender } = render(tree());
    rerender(tree());
    await pass(4100);
    expect(sent().map((event) => event.path)).toEqual(["/bg"]);
    open("/bg/instrumenti");
    rerender(tree());
    await pass(4100);
    open("/bg");
    rerender(tree());
    await pass(4100);
    expect(sent().map((event) => event.path)).toEqual(["/bg", "/bg/instrumenti", "/bg"]);
  });

  it("sends nothing at all after a refusal", async () => {
    refuse(true);
    render(<SiteTracker locale="bg" />);
    act(() => trackFunnelChoice("goal_selected", "bg", "support"));
    await pass(10_000);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("drops what is waiting when the visitor refuses while the page is open", async () => {
    render(<SiteTracker locale="bg" />);
    act(() => trackFunnelChoice("goal_selected", "bg", "support"));
    refuse(true);
    await pass(10_000);
    refuse(false);
    act(() => trackFunnelChoice("goal_selected", "bg", "new_site"));
    await pass(10_000);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("stops after the server says that statistics are off", async () => {
    vi.mocked(fetch).mockImplementation(async () => new Response(JSON.stringify({ enabled: false })));
    render(<SiteTracker locale="bg" />);
    await pass(4100);
    act(() => trackFunnelChoice("goal_selected", "bg", "support"));
    await pass(10_000);
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
