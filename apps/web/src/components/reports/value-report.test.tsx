import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ReportsTab } from "@/components/admin/ops/ReportsTab";
import { Portal } from "@/components/portal/Portal";
import { ValueReportExample } from "@/components/reports/ValueReportExample";
import { ValueReportView } from "@/components/reports/ValueReportView";
import { adminReportTexts } from "@/i18n/admin/value-report";
import { portalBg } from "@/i18n/portal";
import { valueReportTexts } from "@/i18n/value-report";
import { ApiError } from "@/lib/admin-api";
import example from "@/lib/value-report-example.json";
import type { ReportPayload } from "@/lib/value-report";

const calls: { path: string; method: string; body: Record<string, unknown> | null }[] = [];
let answer: (path: string, method: string) => unknown = () => [];
vi.mock("@/lib/admin-api", async (original) => ({
  ...(await original<typeof import("@/lib/admin-api")>()),
  adminFetch: async (path: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push({ path, method, body: init?.body ? JSON.parse(String(init.body)) : null });
    const result = answer(path, method);
    if (result instanceof Error) throw result;
    return structuredClone(result);
  },
}));

const t = valueReportTexts.bg;
const PAYLOAD = example.bg as ReportPayload;
const REAL: ReportPayload = { ...PAYLOAD, synthetic: false };
const card = (key: string) => document.querySelector<HTMLElement>(`[data-metric="${key}"]`)!;

describe("the report itself", () => {
  it("shows every metric with its definition, source, days and date", () => {
    render(<ValueReportView locale="bg" report={REAL} />);
    for (const metric of REAL.metrics) {
      expect(card(metric.key)).toHaveTextContent(t.metrics[metric.key].name);
      expect(card(metric.key)).toHaveTextContent(t.metrics[metric.key].definition);
    }
    expect(card("ai_success_rate")).toHaveTextContent("Успешни: 190 от 200");
    expect(card("ai_success_rate")).toHaveTextContent("Източник: Примерна система за наблюдение");
    expect(card("ai_success_rate")).toHaveTextContent("Данни за: 1 ноември 2026 г. – 30 ноември 2026 г.");
    expect(card("ai_success_rate")).toHaveTextContent("Последен запис: 30 ноември 2026 г.");
    expect(screen.queryByTestId("value-report-synthetic")).toBeNull();
  });

  it("never shows a missing measurement as a number", () => {
    const metrics = REAL.metrics.map((metric) =>
      metric.key === "incidents"
        ? { ...metric, value: "0" }
        : { ...metric, state: "not_measured" as const, value: null, numerator: null, denominator: null, source: null, covered_from: null, covered_to: null, as_of: null, reason: "no_source" as const },
    );
    render(<ValueReportView locale="bg" report={{ ...REAL, metrics }} />);
    expect(card("incidents").querySelector("[data-value]")).toHaveTextContent(/^0$/);
    for (const key of ["availability", "incidents_resolved", "ai_cost_total"]) {
      expect(card(key).querySelector("[data-value]")).toHaveTextContent(new RegExp(`^${t.states.not_measured}$`));
      expect(card(key)).toHaveTextContent(t.reasons.no_source);
      expect(card(key).textContent).not.toMatch(/\d/);
    }
  });

  it("says that a running month is not whole", () => {
    render(<ValueReportView locale="bg" report={{ ...REAL, complete: false }} />);
    expect(screen.getByText(t.incomplete)).toBeInTheDocument();
  });

  it.each(["bg", "en"] as const)("labels the public example before it is opened and inside it (%s)", (locale) => {
    render(<ValueReportExample locale={locale} />);
    const box = screen.getByTestId("value-report-example");
    const label = within(box).getAllByText(valueReportTexts[locale].synthetic)[0];
    expect(label.closest("details")).toBeNull();
    expect(within(box).getByTestId("value-report-synthetic")).toHaveTextContent(valueReportTexts[locale].syntheticNote);
    expect(box.querySelector("details")).not.toHaveAttribute("open");
    expect(box.textContent).not.toMatch(/\{\w+\}|undefined|NaN/);
    if (locale === "en") expect(box.textContent).not.toMatch(/[А-Яа-я]/);
  });
});

describe("reports in the client portal", () => {
  const V2 = { period: "2026-11", version: 2, status: "approved", synthetic: false, approved_at: "2026-12-05T10:00:00Z", superseded_at: null, correction_reason: "Добавен инцидент" };
  const V1 = { period: "2026-11", version: 1, status: "superseded", synthetic: false, approved_at: "2026-12-03T10:00:00Z", superseded_at: "2026-12-05T10:00:00Z", correction_reason: null };
  const respond = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });
  let reports: boolean;
  let ended: boolean;
  const urls: string[] = [];

  beforeEach(() => {
    reports = true;
    ended = false;
    urls.length = 0;
    vi.stubGlobal("fetch", async (url: string) => {
      urls.push(url);
      if (ended) return respond(401, { code: "portal_unauthorized" });
      if (url.endsWith("/dashboard")) return respond(200, { organization: "Tenant A", agents_by_status: {}, open_incidents: 0, evaluations: 0, telemetry: { connected: false }, reports });
      if (url.endsWith("/reports")) return respond(200, [V2, V1]);
      if (url.endsWith("/versions/1")) return respond(200, { ...V1, payload: { ...REAL, limitations: ["Стар отчет"] } });
      if (url.endsWith("/versions/2")) return respond(200, { ...V2, payload: REAL });
      return respond(200, []);
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("opens the approved version and keeps the old one readable, marked as old", async () => {
    render(<Portal t={portalBg} locale="bg" />);
    const user = userEvent.setup();
    await user.click(await screen.findByRole("button", { name: "Покажи отчета за ноември 2026 г., версия 2" }));
    expect(await screen.findByTestId("portal-report")).toHaveTextContent("Поправка: Добавен инцидент");
    expect(screen.queryByText(t.list.old)).toBeNull();
    await user.click(screen.getByRole("button", { name: "Покажи отчета за ноември 2026 г., версия 1" }));
    expect(await screen.findByText("Стар отчет")).toBeInTheDocument();
    expect(screen.getByText(t.list.old)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: t.list.close }));
    expect(screen.queryByTestId("portal-report")).toBeNull();
    expect(urls.some((url) => /organi[sz]ation/.test(url))).toBe(false);
  });

  it("has no link and asks for nothing while reports are off", async () => {
    reports = false;
    render(<Portal t={portalBg} locale="bg" />);
    await screen.findByTestId("portal-organization");
    expect(screen.queryByText(t.list.title)).toBeNull();
    expect(urls.some((url) => url.includes("/reports"))).toBe(false);
  });

  it("empties itself when the session ends, by a click or on returning to the tab", async () => {
    const first = render(<Portal t={portalBg} locale="bg" />);
    const user = userEvent.setup();
    const button = await screen.findByRole("button", { name: /версия 2$/ });
    ended = true;
    await user.click(button);
    expect(await screen.findByTestId("portal-login")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(portalBg.sessionExpired);
    expect(document.body.textContent).not.toContain("Tenant A");
    first.unmount();

    ended = false;
    render(<Portal t={portalBg} locale="bg" />);
    await screen.findByTestId("portal-organization");
    ended = true;
    await act(async () => void document.dispatchEvent(new Event("visibilitychange")));
    await waitFor(() => expect(screen.queryByTestId("portal-organization")).toBeNull());
  });
});

describe("reports for staff", () => {
  const a = adminReportTexts.bg;
  const BASE = "/api/ops/organizations/o1";
  const INPUTS = { incident_monitoring: null, run_monitoring: null, availability: null, tasks: null, checks: null, support_costs: null, human_review: null, next_actions: [], limitations: [] };
  const DRAFT = { id: "r1", period: "2026-11", version: 1, status: "draft", complete: true, generated_at: "2026-12-03T10:00:00Z", approved_at: null, correction_reason: null, lock_version: 3, late_records: 0, inputs: INPUTS, payload: REAL, prepared_by: "Ани", approved_by: null };
  let report: Record<string, unknown>;

  beforeEach(() => {
    calls.length = 0;
    report = { ...DRAFT };
    answer = (path, method) => (method === "GET" && path === `${BASE}/reports` ? [report] : report);
  });
  const open = async (permissions = ["reports.read", "reports.write", "reports.approve"]) => {
    render(<ReportsTab base={BASE} permissions={permissions} />);
    await userEvent.setup().click(await screen.findByRole("button", { name: /^Отвори отчета за ноември 2026/ }));
    return screen.findByTestId("ops-report");
  };
  const writes = () => calls.filter((call) => call.method !== "GET");

  it("prepares the chosen month and approves the version on the screen", async () => {
    await open();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: a.prepare }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({ path: `${BASE}/reports`, method: "POST" });
    expect(writes()[0].body?.period).toMatch(/^\d{4}-\d{2}$/);
    await user.click(screen.getByRole("button", { name: a.approve }));
    await waitFor(() => expect(writes()).toHaveLength(2));
    expect(writes()[1]).toMatchObject({ path: `${BASE}/reports/r1/approve`, body: { expected_version: 3 } });
  });

  it.each([
    [{ late_records: 2 }, "Нови или променени записи след подготовката: 2."],
    [{ complete: false }, a.notFinished],
  ])("does not offer the approval of a report that is not ready (%#)", async (over, text) => {
    report = { ...DRAFT, ...over };
    const view = await open();
    expect(view).toHaveTextContent(text);
    expect(screen.getByRole("button", { name: a.approve })).toBeDisabled();
  });

  it("saves the entered data and keeps an unconfirmed list as not filled in", async () => {
    await open();
    const user = userEvent.setup();
    const form = screen.getByTestId("report-inputs");
    const tasks = within(form.querySelector<HTMLElement>('[data-field="tasks"]')!);
    await user.click(tasks.getByRole("checkbox"));
    await user.type(tasks.getByRole("textbox"), "T-1 | Обновена страница");
    await user.click(within(form).getByRole("button", { name: a.save }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Проверете „Свършени задачи“, ред 1.");
    expect(writes()).toHaveLength(0);
    await user.type(tasks.getByRole("textbox"), " | 2026-11-05");
    await user.click(within(form).getByRole("button", { name: a.save }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toEqual({
      path: `${BASE}/reports/r1`,
      method: "PUT",
      body: { expected_version: 3, inputs: { ...INPUTS, tasks: [{ ref: "T-1", title: "Обновена страница", done_on: "2026-11-05" }] } },
    });
    expect(await screen.findByText(a.saved)).toBeInTheDocument();
  });

  it("corrects an approved report with a reason and offers no editing of it", async () => {
    report = { ...DRAFT, status: "approved", approved_at: "2026-12-04T10:00:00Z", approved_by: "Борис" };
    const view = await open();
    expect(view).toHaveTextContent("от Борис");
    expect(screen.queryByTestId("report-inputs")).toBeNull();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(a.correctReason), "Добавен инцидент");
    await user.click(screen.getByRole("button", { name: a.correct }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({ path: `${BASE}/reports/r1/correction`, body: { reason: "Добавен инцидент" } });
  });

  it("explains a refusal in the staff member's language", async () => {
    await open();
    answer = (_path, method) => (method === "GET" ? [report] : new ApiError(409, "The records changed.", {}, "ops_report_outdated"));
    await userEvent.setup().click(screen.getByRole("button", { name: a.approve }));
    expect(await screen.findByRole("alert")).toHaveTextContent(a.errors.ops_report_outdated);
  });

  it("shows a reader the report and no action", async () => {
    await open(["reports.read"]);
    for (const name of [a.prepare, a.regenerate, a.approve, a.save]) expect(screen.queryByRole("button", { name })).toBeNull();
    expect(screen.getByTestId("value-report")).toBeInTheDocument();
  });

  it("has the same staff texts in both languages", () => {
    const keys = (value: unknown, path = ""): string[] =>
      value && typeof value === "object" ? Object.entries(value).flatMap(([key, item]) => keys(item, `${path}.${key}`)) : [path];
    expect(keys(adminReportTexts.en)).toEqual(keys(adminReportTexts.bg));
    expect(JSON.stringify(adminReportTexts.en)).not.toMatch(/[А-Яа-я]/);
  });
});
