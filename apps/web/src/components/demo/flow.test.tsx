import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FlowRunner } from "@/components/demo/FlowRunner";
import { FlowTeaser } from "@/components/demo/FlowTeaser";
import { MOTION_EVENT } from "@/components/motion/pause";
import { demoFlowTexts } from "@/i18n/demo-flows";
import { demoTexts } from "@/i18n/demos";
import { DEMO_FLOW_KEYS, FLOW_STAGES } from "@/lib/demo-flow-keys";
import { resetSiteFlags } from "@/lib/use-site-flags";

const t = demoFlowTexts.bg;
const fetchMock = vi.fn();
const links = Object.fromEntries(DEMO_FLOW_KEYS.map((key) => [key, { service: "/bg/uslugi/x", contact: "/bg/kontakti?usluga=x" }])) as Parameters<typeof FlowRunner>[0]["links"];

/** The answers of the API for one path of the "missing information" case (apps/api/tests/test_demo_flows.py). */
function answer(decisions: string[]) {
  const last = decisions[decisions.length - 1];
  const provided = decisions.includes("provide");
  const refused = last === "refuse";
  const approved = last === "approve";
  const waiting = !refused && !approved;
  const statuses: Record<string, [string, string]> = {
    received: ["done", "quote_request_received"],
    rules: provided ? ["done", "quote_request_rules"] : ["flagged", "quote_request_missing"],
    clarify: provided ? ["done", "quote_request_provided"] : refused ? ["refused", "refused_here"] : ["waiting", "quote_request_ask"],
    model: provided ? ["done", "quote_request_draft_1"] : ["not_reached", "not_reached"],
    result_rules: provided ? ["done", "result_checked"] : ["not_reached", "not_reached"],
    approval: !provided ? ["not_reached", "not_reached"] : refused ? ["refused", "refused_here"] : approved ? ["done", "approved_here"] : ["waiting", "quote_request_approve"],
    action: refused ? ["stopped", "action_stopped"] : approved ? ["simulated", "quote_request_would_run"] : ["not_reached", "not_reached"],
  };
  const retries = decisions.filter((item) => item === "retry").length;
  return {
    flow: "quote_request",
    case: "missing",
    simulated: true,
    executed: false,
    state: refused ? "stopped" : approved ? "finished" : "waiting",
    attempt: 1 + retries,
    attempts: 3,
    allowed: waiting ? (provided ? ["approve", "refuse"] : ["provide", "refuse"]) : refused && retries < 2 ? ["retry"] : [],
    stages: FLOW_STAGES.map(({ key, actor }) => ({ key, actor, status: statuses[key][0], code: statuses[key][1], items: key === "rules" ? ["contact_present", "scope_present"] : [] })),
    record: [
      { key: "request", before: "quote_request_request", after: "quote_request_request", by: null },
      { key: "detail", before: "quote_request_detail_missing", after: provided ? "quote_request_detail_provided" : "quote_request_detail_missing", by: provided ? "person" : null },
      { key: "draft", before: "draft_none", after: provided ? "quote_request_result_1" : "draft_none", by: provided ? "model" : null },
      { key: "status", before: "status_new", after: refused ? "status_refused" : approved ? "status_approved" : "status_waiting_info", by: "rule" },
    ],
    risk: "high",
    requires_approval: true,
    service: "automation",
  };
}

const requests = () => fetchMock.mock.calls.map(([url, init]) => ({ url, body: JSON.parse((init as RequestInit).body as string) }));
const motion = (reduced: boolean) => vi.stubGlobal("matchMedia", (query: string) => ({ matches: reduced && query.includes("reduce"), media: query, addEventListener() {}, removeEventListener() {} }));
const step = (key: string) => document.querySelector(`[data-step="${key}"]`)!;
const row = (key: string) => document.querySelector(`[data-row="${key}"]`)!;
const click = (id: string) => fireEvent.click(screen.getByTestId(id));
const steps = () => Number(screen.getByTestId("flow-steps").dataset.shown);

async function start() {
  fireEvent.click(screen.getByTestId("choose-missing"));
  click("flow-start");
  await screen.findByTestId("flow-steps");
}
/** Opens every step that is ready, the way a visitor does it by hand. */
function openAll() {
  while (screen.queryByTestId("flow-next")) click("flow-next");
}
async function decide(decision: string) {
  const before = fetchMock.mock.calls.length;
  click(`flow-${decision}`);
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(before + 1));
  await waitFor(() => expect(screen.queryByTestId(`flow-${decision}`)).not.toBeInTheDocument());
  openAll();
}

beforeEach(() => {
  resetSiteFlags({});
  vi.stubGlobal("fetch", fetchMock);
  motion(true);
  fetchMock.mockImplementation(async (_url: string, init: RequestInit) => new Response(JSON.stringify(answer(JSON.parse(init.body as string).decisions)), { status: 200 }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  fetchMock.mockReset();
  resetSiteFlags();
  delete document.documentElement.dataset.motion;
  window.location.hash = "";
});

describe("FlowRunner", () => {
  it("asks for nothing until the visitor starts it, so opening or reloading the page begins nothing", async () => {
    window.location.hash = "#order_stock";
    const { unmount } = render(<FlowRunner locale="bg" links={links} />);
    expect(screen.getByTestId("choose-order_stock")).toBeChecked();
    expect(document.getElementById("order_stock")).toContainElement(screen.getByTestId("choose-order_stock")); // the page opens at it
    expect(screen.getByTestId("flow-badge")).toHaveTextContent(t.badge);
    expect(screen.getByTestId("flow-empty")).toBeInTheDocument();
    unmount();
    render(<FlowRunner locale="bg" links={links} />);
    await act(async () => {});
    expect(fetchMock).not.toHaveBeenCalled();
    expect(window.localStorage.length + window.sessionStorage.length).toBe(0);
  });

  it("offers three processes and three cases and names who does what", () => {
    render(<FlowRunner locale="bg" links={links} />);
    expect(within(screen.getByRole("group", { name: t.processLabel })).getAllByRole("radio")).toHaveLength(3);
    expect(within(screen.getByRole("group", { name: t.caseLabel })).getAllByRole("radio")).toHaveLength(3);
    expect(screen.getByTestId("flow-actors")).toHaveTextContent("модел не се извиква");
  });

  it("with reduced motion shows one step at a time, only when asked", async () => {
    render(<FlowRunner locale="bg" links={links} />);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    fireEvent.click(screen.getByTestId("choose-missing"));
    click("flow-start");
    await act(async () => {});
    await act(async () => {});
    expect(steps()).toBe(1);
    act(() => vi.advanceTimersByTime(20_000));
    expect(steps()).toBe(1);
    click("flow-next");
    expect(steps()).toBe(2);
    expect(step("rules")).toHaveAttribute("data-status", "flagged");
    expect(step("clarify")).toHaveAttribute("data-status", "pending");
    // No decision can be made before its step is on the page.
    expect(screen.queryByTestId("flow-provide")).not.toBeInTheDocument();
    click("flow-next");
    expect(screen.getByTestId("flow-provide")).toBeInTheDocument();
    expect(screen.queryByTestId("flow-next")).not.toBeInTheDocument();
  });

  it("moves on its own otherwise, and stops for its own pause and for the pause of the site", async () => {
    motion(false);
    render(<FlowRunner locale="bg" links={links} />);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    fireEvent.click(screen.getByTestId("choose-missing"));
    click("flow-start");
    await act(async () => {});
    await act(async () => {});
    act(() => vi.advanceTimersByTime(1200));
    expect(steps()).toBe(2);
    click("flow-play");
    expect(screen.getByTestId("flow-play")).toHaveTextContent(t.play);
    act(() => vi.advanceTimersByTime(20_000));
    expect(steps()).toBe(2);
    click("flow-play");
    act(() => {
      document.documentElement.dataset.motion = "paused";
      window.dispatchEvent(new Event(MOTION_EVENT));
    });
    act(() => vi.advanceTimersByTime(20_000));
    expect(steps()).toBe(2);
    click("flow-play");
    act(() => vi.advanceTimersByTime(1200));
    expect(steps()).toBe(3);
    expect(screen.getByTestId("flow-decision")).toBeInTheDocument();
  });

  it("follows the missing information to the approval and shows the record before and after", async () => {
    render(<FlowRunner locale="bg" links={links} />);
    await start();
    openAll();
    expect(row("draft")).toHaveAttribute("data-changed", "false");
    await decide("provide");
    for (const [key, actor] of [["rules", "rule"], ["model", "model"], ["approval", "person"]]) expect(step(key).querySelector(`[data-actor="${actor}"]`)).toBeTruthy();
    expect(row("detail")).toHaveTextContent(t.codes.quote_request_detail_missing);
    expect(row("detail")).toHaveTextContent(t.codes.quote_request_detail_provided);
    expect(row("draft")).toHaveTextContent(`${t.record.changedBy}: ${t.actors.model.name}`);
    expect(step("action")).toHaveAttribute("data-status", "pending");
    await decide("approve");
    expect(step("action")).toHaveAttribute("data-status", "simulated");
    expect(screen.getByTestId("flow-decision")).toHaveTextContent(t.finished);
    expect(requests().map((request) => request.body)).toEqual([
      { case: "missing", decisions: [] },
      { case: "missing", decisions: ["provide"] },
      { case: "missing", decisions: ["provide", "approve"] },
    ]);
    expect(requests()[0].url).toBe("/api/public/demos/flows/quote_request/run");
  });

  it("a refusal stops the next action: only a new attempt is offered, a limited number of times", async () => {
    render(<FlowRunner locale="bg" links={links} />);
    await start();
    openAll();
    await decide("refuse");
    expect(step("clarify")).toHaveAttribute("data-status", "refused");
    expect(step("action")).toHaveAttribute("data-status", "stopped");
    expect(row("status")).toHaveTextContent(t.codes.status_refused);
    const buttons = () => within(screen.getByTestId("flow-decision")).queryAllByRole("button").map((button) => button.textContent);
    expect(buttons()).toEqual([t.decisions.retry]);
    await decide("retry");
    expect(screen.getByTestId("flow-attempt")).toHaveTextContent("Опит 2 от 3");
    await decide("refuse");
    await decide("retry");
    await decide("refuse");
    expect(buttons()).toEqual([]);
    expect(screen.getByTestId("flow-decision")).toHaveTextContent(t.noMoreAttempts);
  });

  it("starts from the beginning again and forgets the path when another case is chosen", async () => {
    render(<FlowRunner locale="bg" links={links} />);
    await start();
    openAll();
    await decide("provide");
    click("flow-start");
    await waitFor(() => expect(requests().at(-1)!.body.decisions).toEqual([]));
    await waitFor(() => expect(steps()).toBe(1));
    fireEvent.click(screen.getByTestId("choose-person"));
    expect(screen.queryByTestId("flow-steps")).not.toBeInTheDocument();
    expect(screen.getByTestId("flow-empty")).toBeInTheDocument();
  });

  it("sends a decision once for a double click and ignores an answer to an earlier choice", async () => {
    let release: (() => void) | undefined;
    render(<FlowRunner locale="bg" links={links} />);
    await start();
    openAll();
    fetchMock.mockImplementationOnce(() => new Promise((resolve) => (release = () => resolve(new Response(JSON.stringify(answer(["provide"])), { status: 200 })))));
    const button = screen.getByTestId("flow-provide");
    fireEvent.click(button);
    fireEvent.click(button);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByTestId("choose-normal"));
    await act(async () => release!());
    expect(screen.queryByTestId("flow-steps")).not.toBeInTheDocument();
  });

  it("explains a limit or a failure in plain words", async () => {
    fetchMock.mockImplementation(async () => new Response("{}", { status: 429 }));
    render(<FlowRunner locale="bg" links={links} />);
    click("flow-start");
    expect(await screen.findByRole("alert")).toHaveTextContent(demoTexts.bg.errors.rateLimited);
    fetchMock.mockImplementation(async () => {
      throw new TypeError("offline");
    });
    click("flow-start");
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(demoTexts.bg.errors.failed));
  });

  it("offers the enquiry only while the project brief is on, and always a plain contact link", async () => {
    const { unmount } = render(<FlowRunner locale="bg" links={links} />);
    await start();
    expect(screen.queryByTestId("add-to-brief")).not.toBeInTheDocument();
    expect(screen.getByTestId("flow-contact")).toHaveAttribute("href", "/bg/kontakti?usluga=x");
    unmount();
    resetSiteFlags({ projectBrief: true });
    render(<FlowRunner locale="bg" links={links} />);
    await start();
    expect(await screen.findByTestId("add-to-brief")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: t.mine.add })).toBeInTheDocument();
  });
});

describe("FlowTeaser", () => {
  it("is drawn only while the demonstrations are on, and links to each process", () => {
    const { container, unmount } = render(<FlowTeaser locale="en" />);
    expect(container).toBeEmptyDOMElement();
    unmount();
    resetSiteFlags({ demoFlows: true });
    render(<FlowTeaser locale="en" />);
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(DEMO_FLOW_KEYS.map((key) => `/en/demo-centre/processes#${key}`));
  });
});
