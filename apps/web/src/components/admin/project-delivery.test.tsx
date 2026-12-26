import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AdminRoleContext } from "@/components/admin/AdminRole";
import { ProjectPanel } from "@/components/admin/ProjectPanel";
import { ProjectsAdmin } from "@/components/admin/ProjectsAdmin";
import { adminDictionaries } from "@/i18n/admin";
import { adminDeliveryTexts } from "@/i18n/admin/project-delivery";
import { deliveryTexts } from "@/i18n/project-delivery";
import { ApiError } from "@/lib/admin-api";

const calls: { path: string; method: string; body: Record<string, unknown> | null }[] = [];
let answer: (path: string, method: string) => unknown;
vi.mock("@/lib/admin-api", async (original) => ({
  ...(await original<typeof import("@/lib/admin-api")>()),
  adminFetch: async (path: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    calls.push({ path, method, body: init?.body ? JSON.parse(String(init.body)) : null });
    const result = answer(path, method);
    if (result instanceof Error) throw result;
    return result;
  },
}));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams("id=p1") }));

const t = adminDeliveryTexts.bg;
const labels = deliveryTexts.bg;
const KEYS = ["code", "domain", "access", "instructions", "tests", "backups", "support_owner", "limitations"] as const;
const change = (over: object = {}) => ({
  id: "c1", number: 1, title: "Още един език", reason: null, scope_impact: "Страниците и на немски", price_kind: "increase", price_amount: "450.00", currency: "EUR",
  time_kind: "none", time_days: null, state: "draft", revision: 4, base_scope_version: 1, decided_at: null, decided_by: null, decision_note: null, can_decide: false, request_id: null, ...over,
});
const PROJECT = {
  id: "p1", reference: "AB12CD34", title: "Бизнес сайт", status: "in_progress", updated_at: "2026-11-10T10:00:00Z", open_requests: 1, customer_email: "client@example.com",
  summary: null, revision: 7, lead_id: null, quotation_id: "q1", quotation_reference: "Q-1", quotation_status: "accepted", scope_version: 1, customer_name: null, contract_reference: null,
  invoice_references: [], maintenance_plan: null, maintenance_note: null, staff_transitions: [],
  milestones: [{ id: "m1", title: "Дизайн", description: null, indicative_timing: null, status: "in_progress", waiting_on: "client", dependency: "Снимките" }],
  events: [
    { id: "e1", kind: "change_request", visibility: "client", author: "client", body: "Искаме и немски", state: "open", meta: null, created_at: "2026-11-09T10:00:00Z" },
    { id: "e2", kind: "approval", visibility: "client", author: "team", body: null, state: null, meta: { action: "change_proposed", change: 1, title: "Още един език" }, created_at: "2026-11-09T11:00:00Z" },
  ],
  results: [{ criterion: 0, text: "Формата изпраща запитване", state: "none", links: [] }],
  changes: [change()] as object[] | null,
  handover: {
    published_at: null as string | null,
    updated_at: null,
    items: KEYS.map((key) => ({ key, state: "pending", holder: "studio", note: null, internal_note: key === "access" ? "Питай хостинга" : null, document: null, document_id: null })),
    blocking: ["code"] as string[],
  },
};
const DOCUMENTS = { documents: [{ id: "d1", title: "Тестове", archived: false }, { id: "d2", title: "Стар", archived: true }] };

let project: typeof PROJECT;
beforeEach(() => {
  project = structuredClone(PROJECT);
  answer = (path, method) => {
    if (method !== "GET") return project;
    if (path.endsWith("/documents")) return path.includes("/projects/p1/") ? { ...DOCUMENTS, limits: { max_bytes: 1, extensions: [], categories: [], upload: false }, documents: DOCUMENTS.documents.map((d) => ({ ...d, category: "design", origin: "staff", versions: [], comments: [], can_add_version: false })) } : [];
    if (path.endsWith("/notifications")) return [];
    return project;
  };
});
afterEach(() => {
  calls.length = 0;
});
const writes = () => calls.filter((call) => call.method !== "GET");

async function open(role: "admin" | "viewer" = "admin") {
  render(
    <AdminRoleContext.Provider value={role}>
      <ProjectsAdmin />
    </AdminRoleContext.Provider>,
  );
  await screen.findByTestId("results-editor");
}

describe("creating a project from an enquiry", () => {
  it("offers no form without an accepted quotation and sends the quotation when there is one", async () => {
    answer = (path, method) => (method === "GET" ? [] : project);
    const { rerender } = render(<ProjectPanel leadId="l1" acceptedQuotationId={null} />);
    expect(await screen.findByTestId("project-needs-quotation")).toHaveTextContent(t.needsQuotation);
    expect(screen.queryByTestId("project-create-form")).toBeNull();
    rerender(<ProjectPanel leadId="l1" acceptedQuotationId="q1" />);
    const form = await screen.findByTestId("project-create-form");
    const user = userEvent.setup();
    const p = adminDictionaries.bg.projects.create;
    await user.type(within(form).getByLabelText(new RegExp(p.email)), "client@example.com");
    await user.type(within(form).getByLabelText(p.projectTitle), "Бизнес сайт");
    await user.click(within(form).getByRole("button", { name: p.submit }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0].body).toMatchObject({ quotation_id: "q1" });
  });

  it("names the refusals in the staff member's language", async () => {
    answer = (_path, method) => (method === "GET" ? [] : new ApiError(422, "A project needs an accepted quotation.", {}, "quotation_required"));
    render(<ProjectPanel leadId="l1" acceptedQuotationId="q1" />);
    const form = await screen.findByTestId("project-create-form");
    const user = userEvent.setup();
    await user.type(within(form).getByLabelText(new RegExp(adminDictionaries.bg.projects.create.email)), "client@example.com");
    await user.type(within(form).getByLabelText(adminDictionaries.bg.projects.create.projectTitle), "Сайт");
    await user.click(within(form).getByRole("button"));
    expect(await screen.findByRole("alert")).toHaveTextContent(t.errors.quotation_required);
  });
});

describe("the delivery side of a project for staff", () => {
  it("links a criterion to a document or a stage, never to an archived document", async () => {
    await open();
    const editor = within(screen.getByTestId("results-editor"));
    const select = editor.getByLabelText("Добави резултат към критерий 1");
    await waitFor(() => expect(within(select).getByRole("option", { name: "Тестове" })).toBeInTheDocument());
    expect(within(select).queryByRole("option", { name: "Стар" })).toBeNull();
    const user = userEvent.setup();
    await user.selectOptions(select, "document:d1");
    await user.selectOptions(select, "document:d1"); // chosen twice, kept once
    await user.selectOptions(select, "stage:m1");
    await user.click(editor.getByRole("button", { name: t.results.save }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toEqual({
      path: "/api/admin/projects/p1/results",
      method: "PUT",
      body: { expected_revision: 7, links: [{ criterion: 0, document_id: "d1" }, { criterion: 0, milestone_id: "m1" }] },
    });
  });

  it("writes a change with an amount only when the price moves, and proposes the revision on the screen", async () => {
    await open();
    const panel = within(screen.getByTestId("changes-admin"));
    const form = within(screen.getByTestId("change-form"));
    const user = userEvent.setup();
    expect(form.queryByLabelText(t.changes.fields.amount)).toBeNull();
    await user.type(form.getByLabelText(t.changes.fields.title), "Немски език");
    await user.type(form.getByLabelText(t.changes.fields.scope), "Пет страници на немски");
    await user.selectOptions(form.getByLabelText(t.changes.fields.price), "increase");
    await user.type(form.getByLabelText(t.changes.fields.amount), "450,50");
    await user.selectOptions(form.getByLabelText(t.changes.fields.time), "longer");
    await user.type(form.getByLabelText(t.changes.fields.days), "10");
    await user.selectOptions(form.getByLabelText(t.changes.fields.request), "e1");
    await user.click(form.getByRole("button", { name: t.changes.save }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toEqual({
      path: "/api/admin/projects/p1/changes",
      method: "POST",
      body: { title: "Немски език", reason: "", scope_impact: "Пет страници на немски", price_kind: "increase", price_amount: "450.50", time_kind: "longer", time_days: 10, request_id: "e1" },
    });
    await user.click(panel.getByRole("button", { name: t.changes.propose }));
    await waitFor(() => expect(writes()).toHaveLength(2));
    expect(writes()[1]).toMatchObject({ path: "/api/admin/projects/p1/changes/c1/propose", body: { expected_revision: 4 } });
  });

  it("offers no editing of a proposed change and nothing at all while changes are off", async () => {
    project.changes = [change({ state: "proposed" })];
    await open();
    const panel = within(screen.getByTestId("changes-admin"));
    expect(panel.queryByRole("button", { name: t.changes.editButton })).toBeNull();
    expect(panel.getByRole("button", { name: t.changes.withdraw })).toBeInTheDocument();
  });

  it("hides the changes while they are switched off", async () => {
    project.changes = null;
    await open();
    expect(screen.queryByTestId("changes-admin")).toBeNull();
  });

  it("saves every handover line, and publishes only when nothing blocks it", async () => {
    await open();
    const editor = within(screen.getByTestId("handover-editor"));
    expect(editor.getByText(/За да го покажете, напишете какво остава за: Код\./)).toBeInTheDocument();
    expect(editor.getByRole("button", { name: t.handover.publish })).toBeDisabled();
    const user = userEvent.setup();
    const code = within(screen.getByTestId("handover-editor").querySelector('[data-key="code"]') as HTMLElement);
    await user.selectOptions(code.getByLabelText(t.handover.state), "handed_over");
    await user.type(code.getByLabelText(t.handover.note), "Хранилището е прехвърлено");
    const ready = structuredClone(project);
    ready.revision = 8;
    ready.handover.blocking = [];
    project = ready;
    await user.click(editor.getByRole("button", { name: t.handover.save }));
    await waitFor(() => expect(editor.getByRole("button", { name: t.handover.publish })).toBeEnabled());
    const items = writes()[0].body?.items as Record<string, unknown>[];
    expect(items.map((item) => item.key)).toEqual([...KEYS]);
    expect(items[0]).toEqual({ key: "code", state: "handed_over", holder: "studio", note: "Хранилището е прехвърлено", internal_note: "", document_id: null });
    expect(items[2].internal_note).toBe("Питай хостинга");
    await user.click(editor.getByRole("button", { name: t.handover.publish }));
    await waitFor(() => expect(writes()).toHaveLength(2));
    expect(writes()[1]).toMatchObject({ path: "/api/admin/projects/p1/handover/publication", body: { expected_revision: 8, published: true } });
  });

  it("sends what a stage waits for, and keeps the ids the server gave to new stages", async () => {
    await open();
    const editor = within(screen.getByTestId("project-milestones-editor"));
    const user = userEvent.setup();
    expect(editor.getByLabelText(t.milestone.waitingOn)).toHaveValue("client");
    await user.click(editor.getByRole("button", { name: adminDictionaries.bg.projects.addMilestone }));
    await user.type(editor.getAllByLabelText(adminDictionaries.bg.projects.milestoneFields.title)[1], "Тестове");
    project = { ...project, revision: 8, milestones: [...project.milestones, { ...project.milestones[0], id: "m2", title: "Тестове", waiting_on: "none", dependency: "" }] };
    await user.click(editor.getByRole("button", { name: adminDictionaries.bg.projects.saveMilestones }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    const sent = writes()[0].body?.milestones as Record<string, unknown>[];
    expect(sent[0]).toMatchObject({ id: "m1", waiting_on: "client", dependency: "Снимките" });
    expect(sent[1]).not.toHaveProperty("id");
    await screen.findByText(adminDictionaries.bg.projects.saved);
    await user.click(editor.getByRole("button", { name: adminDictionaries.bg.projects.saveMilestones }));
    await waitFor(() => expect(writes()).toHaveLength(2));
    expect((writes()[1].body?.milestones as Record<string, unknown>[]).map((row) => row.id)).toEqual(["m1", "m2"]);
  });

  it("lets a viewer read and change nothing", async () => {
    await open("viewer");
    for (const id of ["results-editor", "changes-admin", "handover-editor"]) expect(within(screen.getByTestId(id)).queryByRole("button")).toBeNull();
    expect(screen.queryByTestId("change-form")).toBeNull();
    expect(within(screen.getByTestId("handover-editor")).getAllByRole("group")[0]).toBeDisabled();
    expect(screen.getByTestId("project-history")).toHaveTextContent("Предложена промяна 1: Още един език");
  });
});

describe("staff delivery texts", () => {
  const keys = (value: unknown, path = ""): string[] =>
    value && typeof value === "object" ? Object.entries(value).flatMap(([key, item]) => keys(item, `${path}.${key}`)) : [path];

  it("have the same keys in both languages and a name for every line of the handover list", () => {
    expect(keys(adminDeliveryTexts.en)).toEqual(keys(adminDeliveryTexts.bg));
    expect(JSON.stringify(adminDeliveryTexts.en)).not.toMatch(/[А-Яа-я]/);
    expect(Object.keys(labels.handover.keys)).toEqual([...KEYS]);
  });
});
