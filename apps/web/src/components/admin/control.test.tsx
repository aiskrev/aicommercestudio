import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AdminRoleContext } from "@/components/admin/AdminRole";
import { CHECK_COMMAND, Control } from "@/components/admin/Control";
import { adminDictionaries } from "@/i18n/admin";
import { controlBg, controlEn } from "@/i18n/admin/control";
import type { ControlBusiness, ControlTechnical } from "@/lib/admin-types";

const fetchMock = vi.fn();
vi.mock("@/lib/admin-api", async (original) => ({
  ...(await original<typeof import("@/lib/admin-api")>()),
  adminFetch: (path: string) => fetchMock(path),
}));

const t = adminDictionaries.bg.control;

const metric = (key: string, value: number | null, extra: object = {}) => ({
  key,
  basis: "now" as const,
  unit: "count" as const,
  value,
  counted: value ?? 0,
  of: value ?? 0,
  status: "ok" as const,
  ...extra,
});

const business: ControlBusiness = {
  period_from: "2027-03-01",
  period_to: "2027-03-31",
  timezone: "Europe/Sofia",
  generated_at: "2027-03-31T10:00:00Z",
  excluded_demo: 3,
  metrics: [
    metric("enquiries_unhandled", 4),
    metric("enquiries_new", 7, { basis: "period" }),
    metric("potential_one_time", 2000, { unit: "eur", counted: 2, of: 4 }),
    metric("accepted_value", null, { unit: "eur", basis: "period", status: "no_source", of: 1 }),
    metric("reply_time", 135, { unit: "minutes", basis: "period", counted: 3, of: 7 }),
  ],
  cohort: { window_days: 90, enquiries: 7, accepted: 1, mature: false, share: null },
  quotations: [
    { lead_reference: "AB12CD34", proposal_id: "p", version: 3, status: "expired", published_at: "2027-03-02T10:00:00Z", valid_until: null, decided_at: null },
  ],
  gaps: [
    { key: "enquiry_without_owner", count: 2 },
    { key: "accepted_without_project", count: 0 },
  ],
};

const technical: ControlTechnical = {
  modules: [
    { key: "project_brief", enabled: true },
    { key: "analytics", enabled: false },
  ],
  last_check: {
    finished_at: "2027-03-20T10:00:00Z",
    age_hours: 264,
    stale: true,
    host: "web",
    pages: 280,
    problems: 3,
    findings: { "broken link": ["/bg/a -> 404 (first seen on /bg)"], hreflang: ["/bg/b: x", "/bg/c: y"] },
  },
  failed_since: null,
  stale_after_hours: 168,
};

let served: { business: ControlBusiness; technical: ControlTechnical };

beforeEach(() => {
  served = { business, technical };
  fetchMock.mockImplementation(async (path: string) => (path.includes("/technical") ? served.technical : served.business));
});
afterEach(() => fetchMock.mockReset());

const page = (role: "admin" | "editor" | "viewer" = "admin") =>
  render(<AdminRoleContext.Provider value={role}><Control /></AdminRoleContext.Provider>);

describe("control panel", () => {
  it("shows each figure with its meaning, and no number where there is no source", async () => {
    page();
    const value = async (key: string) => within(await screen.findByTestId(`metric-${key}`));
    expect((await value("enquiries_unhandled")).getByText("4")).toBeInTheDocument();
    expect((await value("reply_time")).getByText("2 ч 15 мин работно време")).toBeInTheDocument();
    const potential = await value("potential_one_time");
    expect(potential.getByText(/2.000,00\s€/)).toBeInTheDocument();
    expect(potential.getByText(/Това не е оферта и не е приход.*Изчислено от 2 от 4 записа/)).toBeInTheDocument();
    const accepted = await value("accepted_value");
    expect(accepted.getByText(t.noSource)).toBeInTheDocument();
    expect(accepted.queryByText(/€|^0$/)).toBeNull();
    expect(screen.getByTestId("control-excluded")).toHaveTextContent("3");
  });

  it("shows no share before the window has passed, the version of a quotation and only real gaps", async () => {
    page();
    const cohort = await screen.findByTestId("control-cohort");
    expect(cohort).toHaveTextContent("Приета оферта имат 1 от 7 запитвания.");
    expect(cohort).not.toHaveTextContent("%");
    const row = screen.getByText("AB12CD34").closest("tr")!;
    expect(row).toHaveTextContent("3изтекла");
    expect(row).toHaveTextContent("без дата");
    expect(within(screen.getByTestId("control-gaps")).getAllByRole("listitem")).toHaveLength(1);
  });

  it("asks for the chosen period, uses it in the export and refuses a wrong one", async () => {
    page();
    await screen.findByTestId("control-excluded");
    const from = screen.getByLabelText(t.from);
    const to = screen.getByLabelText(t.to);
    await userEvent.clear(from);
    await userEvent.type(from, "2027-02-01");
    await userEvent.clear(to);
    await userEvent.type(to, "2027-02-28");
    await userEvent.click(screen.getByRole("button", { name: t.show }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/admin/control/business?from=2027-02-01&to=2027-02-28"));
    expect(await screen.findByRole("link", { name: t.exportCsv })).toHaveAttribute("href", "/api/admin/control/business.csv?from=2027-02-01&to=2027-02-28");
    const calls = fetchMock.mock.calls.length;
    await userEvent.clear(to);
    await userEvent.type(to, "2027-01-01");
    await userEvent.click(screen.getByRole("button", { name: t.show }));
    expect(await screen.findByRole("alert")).toHaveTextContent(t.periodInvalid);
    expect(fetchMock).toHaveBeenCalledTimes(calls);
  });

  it("asks for no business figure for an editor or a viewer", async () => {
    page("viewer");
    await screen.findByTestId("control-technical");
    expect(fetchMock.mock.calls.flat()).toEqual(["/api/admin/control/technical"]);
    expect(screen.queryByLabelText(t.from)).toBeNull();
  });

  it("filters the findings, warns about an old report and gives the command instead of a button", async () => {
    page("editor");
    const box = within(await screen.findByTestId("control-technical"));
    expect(box.getByText(/Отчетът е на 264 часа/)).toBeInTheDocument();
    expect(box.getByText("/bg/b: x")).toBeInTheDocument();
    await userEvent.selectOptions(box.getByLabelText(t.technical.filter), "broken link");
    expect(box.queryByText("/bg/b: x")).toBeNull();
    expect(box.getByText(/\/bg\/a -> 404/)).toBeInTheDocument();
    expect(box.getByText(CHECK_COMMAND)).toBeInTheDocument();
    const modules = within(screen.getByTestId("control-modules")).getAllByRole("listitem").map((item) => item.textContent);
    expect(modules).toEqual(["Резюме от инструментитеВключено", "Статистика на сайтаИзключено"]);
  });

  it("says when no check has run and when one did not finish", async () => {
    served.technical = { ...technical, last_check: null };
    const { unmount } = page("viewer");
    expect(await screen.findByText(t.technical.never)).toBeInTheDocument();
    unmount();
    served.technical = { ...technical, last_check: null, failed_since: "2027-03-21T10:00:00Z" };
    page("viewer");
    expect(await screen.findByText(/не е завършил/)).toBeInTheDocument();
    expect(screen.queryByText(t.technical.clean)).toBeNull();
  });

  it("names the same figures, gaps, parts and findings in both languages", () => {
    const keys = (value: unknown, path = ""): string[] =>
      typeof value === "object" && value !== null ? Object.entries(value).flatMap(([key, inner]) => keys(inner, `${path}.${key}`)) : [path];
    expect(keys(controlEn)).toEqual(keys(controlBg));
  });
});
