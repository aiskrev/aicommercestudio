import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AdminShell } from "@/components/admin/AdminShell";
import { CrmFeaturesProvider } from "@/components/admin/CrmFeaturesContext";
import { LeadCrm } from "@/components/admin/LeadCrm";
import { LeadWork } from "@/components/admin/LeadWork";
import { Today } from "@/components/admin/Today";
import { todayTexts } from "@/i18n/admin/today";
import { ApiError } from "@/lib/admin-api";
import type { LeadWorkState, TodayScreen } from "@/lib/crm-today";

vi.mock("next/navigation", () => ({ usePathname: () => "/admin/today", useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));

const fetchMock = vi.fn();
vi.mock("@/lib/admin-api", async (original) => ({
  ...(await original<typeof import("@/lib/admin-api")>()),
  adminFetch: (path: string, init?: RequestInit) => fetchMock(path, init),
}));

const t = todayTexts.bg;
const REPLY = { state: "waiting", at: null, channel: null, elapsed_minutes: 200, working_minutes: 125 } as const;
const SCREEN: TodayScreen = {
  day: "2026-12-28",
  generated_at: "2026-12-28T10:00:00Z",
  schedule: {
    timezone: "Europe/Sofia",
    hours: [[["09:00", "18:00"]], [["09:00", "18:00"]], [["09:00", "18:00"]], [["09:00", "18:00"]], [["09:00", "18:00"]], [], []],
    working_day: false,
    holiday: { on: "2026-12-28", bg: "Рождество Христово", en: "Christmas" },
    next_holidays: [{ on: "2027-01-01", bg: "Нова година", en: "New Year" }],
    holidays_known: false,
    quotation_expiring_days: 7,
  },
  counts: { unassigned_new: 1, overdue: 0, quotation_expiring: 0, waiting_team: 1, missing_next_step: 0, waiting_client: 0 },
  total: 2,
  items: [
    { lead_id: "l1", lead_reference: "AB12CD34", lead_service: "seo", lead_status: "NEW", received_at: "2026-12-28T06:00:00Z", owner: null, group: "unassigned_new", reasons: [{ code: "new_without_owner", on: null, at: "2026-12-28T06:00:00Z", detail: null }, { code: "no_reply", on: null, at: "2026-12-28T06:00:00Z", detail: null }], waiting_on: "team", since: "2026-12-28T06:00:00Z", first_reply: REPLY, version: 0 },
    { lead_id: "l2", lead_reference: "EF56AB78", lead_service: "retired_service", lead_status: "CONTACTED", received_at: "2026-12-20T06:00:00Z", owner: { id: "a1", name: "Ани Админ" }, group: "waiting_team", reasons: [{ code: "task_today", on: "2026-12-28", at: null, detail: "Обаждане" }], waiting_on: "team", since: "2026-12-20T06:00:00Z", first_reply: { state: "not_recorded", at: null, channel: null, elapsed_minutes: null, working_minutes: null }, version: 2 },
  ],
  truncated: false,
  first_reply: { period_days: 30, enquiries: 2, replied: 0, waiting: 1, not_recorded: 1, median_elapsed_minutes: null, median_working_minutes: null },
};
const WORK: LeadWorkState = {
  version: 2,
  open: true,
  received_at: "2026-12-27T08:00:00Z",
  waiting_on: "client",
  correction: null,
  first_reply: { state: "replied", at: "2026-12-28T09:05:00Z", channel: "phone", elapsed_minutes: 1505, working_minutes: 125 },
  events: [
    { number: 2, kind: "correction", channel: null, occurred_at: null, waiting_on: "client", until: "2027-01-05", undoes: null, undone: true, text: "Чакаме файлове", actor: "Ани Админ", created_at: "2026-12-28T09:10:00Z" },
    { number: 1, kind: "reply", channel: "phone", occurred_at: "2026-12-28T09:05:00Z", waiting_on: null, until: null, undoes: null, undone: false, text: null, actor: "Ани Админ", created_at: "2026-12-28T09:06:00Z" },
  ],
};
const on = { today: true, proposal_documents: false };
const body = (call: unknown[]) => JSON.parse(String((call[1] as RequestInit).body));
const posts = () => fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");

afterEach(() => fetchMock.mockReset());

describe("menu", () => {
  it("shows the day screen only while it is switched on", () => {
    const { unmount } = render(<AdminShell userName="Ани">x</AdminShell>);
    expect(screen.queryByRole("link", { name: t.nav })).toBeNull();
    unmount();
    render(
      <CrmFeaturesProvider value={on}>
        <AdminShell userName="Ани">x</AdminShell>
      </CrmFeaturesProvider>,
    );
    expect(screen.getByRole("link", { name: t.nav })).toHaveAttribute("href", "/admin/today");
  });
});

describe("Today", () => {
  const answer = async (path: string) => (path.startsWith("/api/admin/crm/admins") ? [{ id: "a1", name: "Ани Админ" }] : SCREEN);

  it("shows six groups, each enquiry once with every reason, and no customer detail", async () => {
    fetchMock.mockImplementation(answer);
    render(<Today />);
    const page = await screen.findByTestId("today");
    expect(page.querySelectorAll("[data-group]")).toHaveLength(6);
    expect(page.querySelectorAll("[data-lead]")).toHaveLength(2);
    const first = page.querySelector<HTMLElement>('[data-lead="AB12CD34"]')!;
    expect(within(first).getByRole("link")).toHaveAttribute("href", "/admin/leads/l1");
    expect(within(first).getByTestId("today-reasons").children).toHaveLength(2);
    expect(first).toHaveTextContent("Чака първи отговор: 2 ч 5 мин работно време");
    const second = page.querySelector<HTMLElement>('[data-lead="EF56AB78"]')!;
    expect(second).toHaveTextContent("retired_service");
    expect(second).toHaveTextContent("Действие за днес: Обаждане");
    expect(second).toHaveTextContent(t.reply.not_recorded);
    expect(within(page.querySelector<HTMLElement>('[data-group="overdue"]')!).getByText(t.empty)).toBeInTheDocument();
  });

  it("explains the holiday, warns about missing dates and never calls a missing figure zero", async () => {
    fetchMock.mockImplementation(answer);
    render(<Today />);
    const schedule = await screen.findByTestId("today-schedule");
    expect(schedule).toHaveTextContent("Днес е почивен ден: Рождество Христово.");
    expect(schedule).toHaveTextContent(t.schedule.unknown);
    expect(schedule).toHaveTextContent(t.schedule.note);
    expect(screen.getByTestId("today-first-reply")).toHaveTextContent(`${t.stats.median}${t.stats.none}`);
  });

  it("filters by owner on the server and writes nothing", async () => {
    fetchMock.mockImplementation(answer);
    render(<Today />);
    await screen.findByTestId("today");
    await userEvent.selectOptions(screen.getByLabelText(t.ownerFilter.label), "me");
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/admin/crm/today?owner=me", undefined));
    expect(fetchMock.mock.calls.every(([, init]) => !init?.method || init.method === "GET")).toBe(true);
  });

  it("offers another try when the list does not load", async () => {
    fetchMock.mockImplementation(async (path: string) => {
      if (path.startsWith("/api/admin/crm/admins")) return [];
      throw new ApiError(500, "Грешка", {}, "error", "req-1");
    });
    render(<Today />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Грешка");
  });
});

describe("LeadWork", () => {
  const mount = (features = on) =>
    render(
      <CrmFeaturesProvider value={features}>
        <LeadWork leadId="l1" />
      </CrmFeaturesProvider>,
    );

  it("stays out of the way and asks nothing while it is switched off", () => {
    mount({ today: false, proposal_documents: true });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByTestId("lead-work")).toBeNull();
  });

  it("says when the first load fails and offers another try", async () => {
    fetchMock.mockRejectedValueOnce(new ApiError(500, "Грешка", {}, "error", "req-1"));
    mount();
    const problem = await screen.findByRole("alert");
    expect(problem).toHaveTextContent("Грешка");
    expect(problem).toHaveTextContent("req-1");
    expect(screen.getByRole("heading", { name: t.work.title })).toBeInTheDocument();
    fetchMock.mockResolvedValue(WORK);
    await userEvent.click(within(problem).getByRole("button"));
    expect(await screen.findByTestId("lead-work")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows nothing when the server says that the day screen is off", async () => {
    fetchMock.mockRejectedValue(new ApiError(404, "Not found", {}, "not_found"));
    const { container } = mount();
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await waitFor(() => expect(container).toBeEmptyDOMElement());
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("separates the first real reply from the site's confirmation and shows what was taken back", async () => {
    fetchMock.mockResolvedValue(WORK);
    mount();
    expect(await screen.findByTestId("work-first-reply")).toHaveTextContent("телефон. След 2 ч 5 мин работно време (1 ден 1 ч общо)");
    expect(screen.getByTestId("lead-work")).toHaveTextContent(t.work.automatic);
    expect(screen.getByTestId("work-turn")).toHaveTextContent(t.work.state.client);
    const undone = screen.getByTestId("work-history").querySelector<HTMLElement>('[data-entry="2"]')!;
    expect(undone).toHaveAttribute("data-undone", "true");
    expect(within(undone).queryByRole("button")).toBeNull();
  });

  it("records a reply with the version it saw", async () => {
    fetchMock.mockImplementation(async (_path: string, init?: RequestInit) => (init?.method === "POST" ? { ...WORK, version: 3 } : WORK));
    mount();
    await userEvent.click(await screen.findByRole("button", { name: t.work.form.save }));
    await screen.findByText(t.work.saved);
    expect(posts()[0][0]).toBe("/api/admin/leads/l1/work");
    expect(body(posts()[0])).toMatchObject({ expected_version: 2, kind: "reply", channel: "email" });
    expect(body(posts()[0]).occurred_at).toMatch(/Z$/);
    expect(body(posts()[0])).not.toHaveProperty("waiting_on");
  });

  it("asks for a reason with a correction and sends only its own fields", async () => {
    fetchMock.mockImplementation(async () => WORK);
    mount();
    await userEvent.selectOptions(await screen.findByLabelText(t.work.form.kind), "correction");
    expect(screen.getByLabelText(t.work.form.reason)).toBeRequired();
    await userEvent.type(screen.getByLabelText(t.work.form.reason), "Чакаме файлове");
    await userEvent.click(screen.getByRole("button", { name: t.work.form.save }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(body(posts()[0])).toEqual({ expected_version: 2, kind: "correction", waiting_on: "client", until: null, text: "Чакаме файлове" });
  });

  it("shows the newer state when a colleague was first, and keeps what was typed", async () => {
    let reads = 0;
    fetchMock.mockImplementation(async (_path: string, init?: RequestInit) => {
      if (init?.method === "POST") throw new ApiError(409, "stale", {}, "work_stale");
      reads += 1;
      return reads === 1 ? WORK : { ...WORK, version: 5, waiting_on: "team" };
    });
    mount();
    await userEvent.type(await screen.findByLabelText(t.work.form.note), "Моята бележка");
    await userEvent.click(screen.getByRole("button", { name: t.work.form.save }));
    expect(await screen.findByRole("alert")).toHaveTextContent(t.work.errors.work_stale);
    await waitFor(() => expect(screen.getByTestId("work-turn")).toHaveTextContent(t.work.state.team));
    expect(screen.getByLabelText(t.work.form.note)).toHaveValue("Моята бележка");
  });

  it("takes an entry back only with a reason", async () => {
    fetchMock.mockImplementation(async () => WORK);
    mount();
    await userEvent.click(await screen.findByRole("button", { name: `${t.work.undo} 1` }));
    await userEvent.type(screen.getByLabelText(t.work.undoReason), "Грешно запитване");
    await userEvent.click(screen.getByRole("button", { name: t.work.undoConfirm }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(body(posts()[0])).toEqual({ expected_version: 2, kind: "undo", undoes: 1, text: "Грешно запитване" });
  });

  it("proposes a question in the client's language and sends it nowhere", async () => {
    fetchMock.mockImplementation(async (path: string) => (path.endsWith("/next-question") ? { locale: "en", questions: [{ code: "volume", source: "brief", text: "How many?" }], text: "Hello,\nHow many?" } : WORK));
    mount();
    await userEvent.click(await screen.findByRole("button", { name: t.work.question.prepare }));
    const text = await screen.findByLabelText("Текст (английски)");
    expect(text).toHaveValue("Hello,\nHow many?");
    expect(text).toHaveAttribute("lang", "en");
    expect(posts()).toHaveLength(0);
    await userEvent.click(screen.getByRole("button", { name: t.work.question.approve }));
    await waitFor(() => expect(posts()).toHaveLength(1));
    expect(body(posts()[0])).toMatchObject({ kind: "question", text: "Hello,\nHow many?" });
    expect(await screen.findByText(t.work.question.approved)).toBeInTheDocument();
  });
});

describe("owner of an enquiry", () => {
  it("does not overwrite an owner a colleague has just set", async () => {
    const changed = vi.fn();
    fetchMock.mockImplementation(async (path: string, init?: RequestInit) => {
      if (init?.method === "PUT") throw new ApiError(409, "stale", {}, "owner_stale");
      return path.endsWith("/customer") ? { has_account: false, account_verified: false, projects: [], quotations: [] } : path.endsWith("/admins") ? [{ id: "a1", name: "Ани Админ" }] : [];
    });
    render(<LeadCrm leadId="l1" ownerId="a1" onOwnerChanged={changed} />);
    const form = await screen.findByTestId("lead-owner-form");
    await userEvent.click(within(form).getByRole("button"));
    expect(await screen.findByRole("alert")).toHaveTextContent(t.ownerStale);
    expect(body(fetchMock.mock.calls.find(([, init]) => init?.method === "PUT")!)).toEqual({ owner_id: "a1", expected_owner_id: "a1" });
    expect(changed).toHaveBeenCalled();
  });
});
