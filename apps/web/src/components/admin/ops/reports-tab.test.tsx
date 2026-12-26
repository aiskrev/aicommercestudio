import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ReportsTab } from "@/components/admin/ops/ReportsTab";
import { adminReportTexts } from "@/i18n/admin/value-report";
import { ApiError } from "@/lib/admin-api";
import example from "@/lib/value-report-example.json";

const calls: { path: string; method: string; body: Record<string, unknown> | null }[] = [];
let answer: (path: string, method: string) => unknown;
vi.mock("@/lib/admin-api", async (original) => ({
  ...(await original<typeof import("@/lib/admin-api")>()),
  adminFetch: async (path: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push({ path, method, body: init?.body ? JSON.parse(String(init.body)) : null });
    const result = await answer(path, method);
    if (result instanceof Error) throw result;
    return structuredClone(result);
  },
}));

const a = adminReportTexts.bg;
const BASE = "/api/ops/organizations/o1";
const INPUTS = { incident_monitoring: null, run_monitoring: null, availability: null, tasks: null, checks: null, support_costs: null, human_review: null, next_actions: [], limitations: [] as string[] };
const DRAFT = { id: "r1", period: "2026-11", version: 1, status: "draft", complete: true, generated_at: "2026-12-03T10:00:00Z", approved_at: null, correction_reason: null, lock_version: 3, late_records: 0, inputs: INPUTS, payload: { ...example.bg, synthetic: false }, prepared_by: "Ани", approved_by: null };
let report: typeof DRAFT;

beforeEach(() => {
  calls.length = 0;
  report = structuredClone(DRAFT);
  answer = (path, method) => (method === "GET" && path === `${BASE}/reports` ? [report] : report);
});
const writes = () => calls.filter((call) => call.method !== "GET");
const button = (name: string) => screen.getByRole("button", { name });
const limits = () => within(screen.getByTestId("report-inputs")).getByLabelText(new RegExp(`^${a.fields.limits}`));
// The first lookup of a file also waits for the cold start, which takes more than the default second on a busy machine.
const row = () => screen.findByRole("button", { name: /^Отвори отчета за ноември 2026/ }, { timeout: 10_000 });

async function open() {
  render(<ReportsTab base={BASE} permissions={["reports.read", "reports.write", "reports.approve"]} />);
  const user = userEvent.setup();
  await user.click(await row());
  await screen.findByTestId("ops-report");
  return user;
}

describe("unsaved data of a monthly report", () => {
  it("stops the approval and the new reading until it is saved, and says why", async () => {
    const user = await open();
    expect(button(a.approve)).toBeEnabled();
    expect(screen.queryByText(a.unsaved)).toBeNull();

    await user.type(limits(), "Няма наблюдение");
    for (const name of [a.approve, a.regenerate]) {
      expect(button(name)).toBeDisabled();
      expect(button(name)).toHaveAccessibleDescription(a.unsaved);
    }
    await user.click(button(a.approve));
    expect(writes()).toHaveLength(0);

    report = { ...report, lock_version: 4, inputs: { ...INPUTS, limitations: ["Няма наблюдение"] } };
    await user.click(button(a.save));
    await waitFor(() => expect(button(a.approve)).toBeEnabled());
    expect(writes()[0].body).toMatchObject({ expected_version: 3, inputs: { limitations: ["Няма наблюдение"] } });
    expect(limits()).toHaveValue("Няма наблюдение");
    expect(screen.getByRole("status")).toHaveTextContent(a.saved);
    await user.click(button(a.approve));
    await waitFor(() => expect(writes()).toHaveLength(2));
    expect(writes()[1]).toMatchObject({ path: `${BASE}/reports/r1/approve`, body: { expected_version: 4 } });
  });

  it("can be given up, which frees the approval", async () => {
    const user = await open();
    await user.type(limits(), "Грешка");
    await user.click(button(a.discard));
    expect(limits()).toHaveValue("");
    expect(button(a.approve)).toBeEnabled();
    expect(screen.queryByRole("button", { name: a.discard })).toBeNull();
  });

  it("stays when the report on the server is newer, and never overwrites what a colleague entered", async () => {
    const user = await open();
    await user.type(limits(), "Моят текст");
    report = { ...report, lock_version: 5, inputs: { ...INPUTS, limitations: ["Текст на колега"] } };
    await user.click(await row());
    await waitFor(() => expect(calls.filter((call) => call.path === `${BASE}/reports/r1`)).toHaveLength(2));
    expect(limits()).toHaveValue("Моят текст");

    answer = (path, method) => (method === "PUT" ? new ApiError(409, "stale", {}, "ops_stale") : path === `${BASE}/reports` ? [report] : report);
    await user.click(button(a.save));
    expect(await screen.findByRole("alert")).toHaveTextContent(a.errors.ops_stale);
    expect(writes()[0].body).toMatchObject({ expected_version: 3 });
    expect(limits()).toHaveValue("Моят текст");
    await user.click(button(a.discard));
    expect(limits()).toHaveValue("Текст на колега");
  });

  it("keeps what is typed while the earlier text is being saved", async () => {
    const user = await open();
    await user.type(limits(), "Първи ред");
    let finish: (value: unknown) => void = () => undefined;
    answer = (path, method) => (method === "PUT" ? new Promise((resolve) => (finish = resolve)) : path === `${BASE}/reports` ? [report] : report);
    await user.click(button(a.save));
    await user.type(limits(), "{enter}Втори ред");
    report = { ...report, lock_version: 4, inputs: { ...INPUTS, limitations: ["Първи ред"] } };
    await act(async () => finish(report));
    expect(limits()).toHaveValue("Първи ред\nВтори ред");
    expect(button(a.approve)).toBeDisabled();
    await user.click(button(a.save));
    await waitFor(() => expect(writes()).toHaveLength(2));
    expect(writes()[1].body).toMatchObject({ expected_version: 4, inputs: { limitations: ["Първи ред", "Втори ред"] } });
  });
});
