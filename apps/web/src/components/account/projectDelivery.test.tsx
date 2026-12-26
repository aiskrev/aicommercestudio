import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DeliveryProjects } from "@/components/account/DeliveryProjects";
import { getDictionary } from "@/i18n";
import { locales } from "@/i18n/config";
import { deliveryTexts, fillText } from "@/i18n/project-delivery";
import { projectTexts } from "@/i18n/projects";
import { PRICE_TAX_TREATMENT } from "@/lib/prices";

const router = { push: vi.fn(), replace: vi.fn() };
const ID = "11111111-2222-4333-8444-555555555555";
const CHANGE = "cccccccc-2222-4333-8444-555555555555";
const DOC = "aaaaaaaa-2222-4333-8444-555555555555";
let search = "";
vi.mock("next/navigation", () => ({ useRouter: () => router, useSearchParams: () => new URLSearchParams(search) }));

const t = deliveryTexts.bg;
const reply = (status: number, body: unknown) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));

const change = (over: object = {}) => ({
  id: CHANGE,
  number: 1,
  title: "Още един език",
  reason: "Нови клиенти в Германия",
  scope_impact: "Всички страници и на немски.",
  price_kind: "increase",
  price_amount: "450.00",
  currency: "EUR",
  time_kind: "longer",
  time_days: 10,
  state: "proposed",
  revision: 2,
  base_scope_version: 1,
  decided_at: null,
  decided_by: null,
  decision_note: null,
  can_decide: true,
  ...over,
});
const DETAIL = {
  id: ID,
  reference: "AB12CD34",
  title: "Бизнес сайт",
  status: "in_progress",
  updated_at: "2026-11-10T10:00:00Z",
  open_requests: 0,
  summary: null,
  revision: 3,
  quotation_reference: null,
  quotation_status: null,
  scope_version: 1,
  scope: { scope: "Сайт с пет страници.", deliverables: ["Пет страници"], assumptions: [], exclusions: [], acceptance_criteria: ["Формата изпраща запитване"] },
  contract_reference: null,
  invoice_references: [],
  maintenance_plan: null,
  maintenance_note: null,
  milestones: [],
  events: [{ id: "e1", kind: "approval", author: "team", mine: false, body: null, state: null, parent_id: null, meta: { action: "change_proposed", change: 1, title: "Още един език" }, created_at: "2026-11-09T10:00:00Z" }],
  allowed_actions: ["support"],
  overview: {
    expected_from_you: [
      { kind: "decide_document", title: "Дизайн", version: 2, detail: null, can_act: true },
      { kind: "stage", title: "Съдържание", version: null, detail: "Текстовете за услугите", can_act: true },
    ],
    we_are_doing: [
      { kind: "stage", title: "Изработка", timing: "2 седмици" },
      { kind: "answer_request", title: "change_request", timing: null },
    ],
    last_confirmed: { kind: "document", title: "Структура", version: 1, at: "2026-11-08T10:00:00Z", by: "client" },
    next_result: { title: "Изработка", indicative_timing: "2 седмици", in_progress: true },
    dependencies: [{ who: "client", text: "Текстовете за услугите", stage: "Съдържание" }],
    documents: { total: 3, waiting_decision: 1, changed_since_review: 2 },
  },
  results: [
    { criterion: 0, text: "Формата изпраща запитване", state: "delivered", links: [{ kind: "document", id: DOC, title: "Тестове", version: 1, state: "delivered", at: null }] },
    { criterion: 1, text: "Сайтът работи на телефон", state: "none", links: [] },
    { criterion: 2, text: "Има резервно копие", state: "unavailable", links: [{ kind: "document", id: "gone", title: null, version: null, state: "unavailable", at: null }] },
  ],
  changes: [change()],
  handover: null as object | null,
};
const since = (over: object = {}) => ({
  reviewed_version: 1,
  reviewed_at: "2026-11-05T10:00:00Z",
  current_version: 3,
  up_to_date: false,
  reviewed_version_available: true,
  compared_with: 1,
  new_versions: [
    { number: 2, published_at: "2026-11-08T10:00:00Z", note: "Нови цветове" },
    { number: 3, published_at: "2026-11-09T10:00:00Z", note: null },
  ],
  same_content: false,
  file_name: { before: "plan.pdf", after: "plan-final.pdf" },
  file_type: null,
  file_size: { before: 2048, after: 4096 },
  new_team_comments: 1,
  approved_version: 1,
  ...over,
});
const documents = (review: object | null) => ({
  documents: [
    {
      id: DOC,
      title: "План",
      category: "design",
      origin: "staff",
      revision: 1,
      created_at: "2026-11-01T10:00:00Z",
      versions: [{ number: 3, filename: "plan-final.pdf", content_type: "application/pdf", size_bytes: 4096, sha256: "a".repeat(64), note: null, state: "published", published_at: "2026-11-09T10:00:00Z", created_at: "2026-11-09T10:00:00Z", uploaded_by: "team", mine: false, downloadable: true, approval: null }],
      comments: [],
      can_add_version: false,
      since_review: review,
    },
  ],
  limits: { max_bytes: 1, extensions: [], categories: [], client_categories: [], upload: true, client_upload: false },
  can_decide: true,
});

const fetchMock = vi.fn();
let docs: (init?: RequestInit) => Promise<Response>;

beforeEach(() => {
  search = `p=${ID}`;
  docs = () => reply(404, { code: "not_found" });
  vi.stubGlobal("fetch", (url: string, init?: RequestInit) => (String(url).includes("/documents") ? docs(init) : fetchMock(url, init)));
});
afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
  router.replace.mockReset();
});

async function open(detail: object = DETAIL) {
  fetchMock.mockImplementation(() => reply(200, detail));
  render(<DeliveryProjects locale="bg" />);
  return screen.findByTestId("project-detail");
}

describe("what is expected and what comes next", () => {
  it("separates the customer's part from the team's, and names the last confirmed stage, the next result and the dependencies", async () => {
    await open();
    const expected = screen.getByTestId("project-expected");
    expect(expected).toHaveTextContent("Какво очакваме от вас");
    expect(expected).toHaveTextContent("Решете за документа „Дизайн“, версия 2.");
    expect(within(expected).getByRole("link", { name: t.overview.goTo })).toHaveAttribute("href", "#p-documents");
    expect(expected).toHaveTextContent("Текстовете за услугите");
    const doing = screen.getByTestId("project-doing");
    expect(doing).toHaveTextContent("Какво правим ние");
    expect(doing).toHaveTextContent("Работим по етап „Изработка“.");
    expect(doing).toHaveTextContent(t.overview.doingItems.change_request);
    expect(screen.getByTestId("project-confirmed")).toHaveTextContent("Документ „Структура“, версия 1");
    expect(screen.getByTestId("project-next")).toHaveTextContent("Изработка");
    expect(screen.getByTestId("project-dependencies")).toHaveTextContent("Текстовете за услугите (от вас, за етап „Съдържание“)");
    expect(screen.getByTestId("project-documents-count")).toHaveTextContent("Общо: 3. Чакат решение: 1. С нова версия след вашия преглед: 2.");
  });

  it("says plainly when nothing is known, and shows no link to a module that is off", async () => {
    const detail = await open({
      ...DETAIL,
      overview: { expected_from_you: [], we_are_doing: [], last_confirmed: null, next_result: null, dependencies: [], documents: null },
      results: [],
      changes: null,
    });
    for (const text of [t.overview.expectedNone, t.overview.doingNone, t.overview.confirmedNone, t.overview.nextNone, t.overview.dependenciesNone])
      expect(detail).toHaveTextContent(text);
    expect(detail.querySelector('a[href="#p-documents"]')).toBeNull();
    expect(screen.queryByText(t.changes.title)).not.toBeInTheDocument();
    expect(screen.queryByText(t.results.title)).not.toBeInTheDocument();
    expect(screen.queryByText(t.handover.title)).not.toBeInTheDocument();
    // Without results the criteria stay in the scope, where they were before.
    expect(detail).toHaveTextContent("Формата изпраща запитване");
  });

  it("tells a member without the approver role who decides", async () => {
    await open({ ...DETAIL, overview: { ...DETAIL.overview, expected_from_you: [{ kind: "approve_scope", title: null, version: 1, detail: null, can_act: false }] } });
    const expected = screen.getByTestId("project-expected");
    expect(expected).toHaveTextContent(t.overview.ownersOnly);
    expect(within(expected).queryByRole("link")).toBeNull();
  });
});

describe("results by acceptance criterion", () => {
  it("shows what meets each criterion, and says so when nothing does or the document is gone", async () => {
    await open();
    const [first, second, third] = within(screen.getByTestId("project-results")).getAllByRole("listitem");
    expect(first).toHaveTextContent("Формата изпраща запитване");
    expect(first).toHaveTextContent(t.results.states.delivered);
    expect(first).toHaveTextContent("Документ „Тестове“, версия 1");
    expect(second).toHaveTextContent(t.results.states.none);
    expect(third).toHaveTextContent(t.results.missing);
  });
});

describe("a scope change", () => {
  it("shows the effect on scope, price and time and says that the accepted offer stays", async () => {
    const detail = await open();
    const list = screen.getByTestId("project-changes");
    expect(list).toHaveTextContent("Всички страници и на немски.");
    expect(list.querySelector('[data-field="price"]')?.textContent?.replace(/\s/g, " ")).toMatch(/^По-висока с 450,00 (€|EUR)$/);
    expect(list.querySelector('[data-field="time"]')).toHaveTextContent("По-дълъг, дни: 10");
    expect(detail).toHaveTextContent("Приетата оферта остава същата.");
    expect(screen.getByTestId("project-history")).toHaveTextContent("Предложена промяна 1: Още един език");
  });

  it("says about VAT next to an amount what the published prices say, and nothing where there is no amount", async () => {
    const none = { price_kind: "to_be_quoted", price_amount: null };
    await open({ ...DETAIL, changes: [change(), change({ id: "other", number: 2, ...none })] });
    const [priced, unpriced] = within(screen.getByTestId("project-changes")).getAllByRole("listitem");
    expect(priced.querySelector('[data-field="price"] + [data-field="tax"]')).toHaveTextContent(t.changes.tax);
    expect(unpriced.querySelector('[data-field="tax"]')).toBeNull();
    // On VAT registration the treatment and the public note change; this keeps the sentence here with them.
    expect(PRICE_TAX_TREATMENT).toBe("not_vat_registered");
    expect(getDictionary("bg").prices.note).toContain(deliveryTexts.bg.changes.tax);
    expect(getDictionary("en").prices.note).toContain(deliveryTexts.en.changes.tax.replace("Prices are", "They are"));
  });

  it("needs the statement, needs a reason to decline, and sends the revision the person read", async () => {
    await open();
    const user = userEvent.setup();
    const form = screen.getByTestId("change-decision");
    await user.click(within(form).getByRole("button", { name: t.changes.agree }));
    expect(await screen.findByRole("alert")).toHaveTextContent(t.changes.confirmNeeded);
    await user.click(within(form).getByRole("checkbox"));
    await user.click(within(form).getByRole("button", { name: t.changes.decline }));
    expect(await screen.findByRole("alert")).toHaveTextContent(t.changes.noteRequired);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockImplementation(() => reply(200, { ...DETAIL, changes: [change({ state: "agreed", can_decide: false, decided_at: "2026-11-11T10:00:00Z", decided_by: "you" })] }));
    await user.click(within(form).getByRole("button", { name: t.changes.agree }));
    await waitFor(() => expect(screen.queryByTestId("change-decision")).not.toBeInTheDocument());
    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toBe(`/api/projects/${ID}/changes/${CHANGE}/decision`);
    expect(JSON.parse(init.body)).toEqual({ expected_revision: 2, decision: "agree", note: null });
    expect(screen.getByTestId("project-changes")).toHaveTextContent(t.changes.states.agreed);
  });

  it("explains a change that moved meanwhile, loads the new text and forgets the old tick", async () => {
    await open();
    const user = userEvent.setup();
    await user.click(screen.getByRole("checkbox"));
    fetchMock.mockImplementation((_url: string, init?: RequestInit) =>
      init?.method === "POST" ? reply(409, { code: "change_stale" }) : reply(200, { ...DETAIL, changes: [change({ revision: 3, scope_impact: "Само две страници на немски." })] }),
    );
    await user.click(screen.getByRole("button", { name: t.changes.agree }));
    expect(await screen.findByText("Само две страници на немски.")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(t.changes.stale);
    expect(screen.getByRole("checkbox")).not.toBeChecked();
  });

  it.each([
    [{ price_kind: "none", price_amount: null, time_kind: "none", time_days: null }, t.changes.prices.none, t.changes.times.none],
    [{ price_kind: "to_be_quoted", price_amount: null, time_kind: "unknown", time_days: null }, t.changes.prices.to_be_quoted, t.changes.times.unknown],
  ])("never shows an amount or days that were not given (%#)", async (over, price, time) => {
    await open({ ...DETAIL, changes: [change(over)] });
    const list = screen.getByTestId("project-changes");
    expect(list.querySelector('[data-field="price"]')?.textContent).toBe(price);
    expect(list.querySelector('[data-field="time"]')?.textContent).toBe(time);
    expect(list.textContent).not.toMatch(/\{|null|undefined|NaN/);
  });

  it("offers no answer to a member who may not decide", async () => {
    await open({ ...DETAIL, changes: [change({ can_decide: false })] });
    expect(screen.queryByTestId("change-decision")).toBeNull();
    expect(screen.getByTestId("project-changes")).toHaveTextContent(t.overview.ownersOnly);
  });

  it("names nobody who could still answer once the project is completed", async () => {
    await open({ ...DETAIL, status: "completed", changes: [change({ can_decide: false })] });
    expect(screen.queryByTestId("change-decision")).toBeNull();
    expect(screen.getByTestId("project-changes")).not.toHaveTextContent(t.overview.ownersOnly);
  });
});

describe("the handover list", () => {
  it("shows every line with its state and holder", async () => {
    await open({
      ...DETAIL,
      handover: {
        published_at: "2026-11-20T10:00:00Z",
        updated_at: "2026-11-21T10:00:00Z",
        items: [
          { key: "code", state: "handed_over", holder: "client", note: "Хранилището е прехвърлено", document: null },
          { key: "backups", state: "not_applicable", holder: "studio", note: null, document: null },
          { key: "instructions", state: "ready", holder: "client", note: null, document: { id: DOC, title: "Ръководство" } },
        ],
      },
    });
    const list = screen.getByTestId("project-handover");
    expect(list.querySelector('[data-key="code"]')).toHaveTextContent("Предадено · Държи го: вашата организация");
    expect(list.querySelector('[data-key="backups"]')?.textContent).not.toContain(t.handover.holder);
    expect(list.querySelector('[data-key="instructions"]')).toHaveTextContent("Документ: Ръководство");
    expect(screen.getByText(/Тук няма пароли и ключове/)).toBeInTheDocument();
  });
});

describe("what changed in a document since the last review", () => {
  it("lists the new versions, says when nothing was written about one, and warns that the approval is for the old one", async () => {
    docs = () => reply(200, documents(since()));
    await open();
    const box = await screen.findByTestId("document-review");
    expect(box).toHaveTextContent("Нови цветове");
    expect(box).toHaveTextContent(t.review.noNote);
    expect(box).toHaveTextContent("Име на файла: plan.pdf → plan-final.pdf");
    expect(box).toHaveTextContent("Размер: 2 KB → 4 KB");
    expect(box).toHaveTextContent("Нови коментари от екипа: 1");
    expect(box).toHaveTextContent(fillText(t.review.approved, { version: 1 }));
    expect(box).toHaveTextContent("То не е одобрение.");
  });

  it("marks the version on the screen, and explains a newer one", async () => {
    docs = () => reply(200, documents(since()));
    await open();
    const user = userEvent.setup();
    const button = await screen.findByRole("button", { name: "Отбележи версия 3 като прегледана" });
    const sent: RequestInit[] = [];
    docs = (init) => {
      sent.push(init ?? {});
      return reply(409, { code: "version_conflict" });
    };
    await user.click(button);
    expect(await screen.findByText(t.review.stale)).toBeInTheDocument();
    expect(JSON.parse(String(sent[0].body))).toEqual({ version: 3 });
    docs = () => reply(200, documents(since({ up_to_date: true, reviewed_version: 3, compared_with: null, new_versions: [], new_team_comments: 0, approved_version: null })));
    await user.click(button);
    await waitFor(() => expect(screen.getByTestId("document-review")).toHaveAttribute("data-current", "true"));
    expect(within(screen.getByTestId("document-review")).queryByRole("button")).toBeNull();
  });

  it("says when the reviewed version was withdrawn, and shows nothing about a first own upload", async () => {
    docs = () => reply(200, documents(since({ reviewed_version: 4, reviewed_version_available: false, compared_with: null, new_versions: [], approved_version: null })));
    await open();
    expect(await screen.findByTestId("document-review")).toHaveTextContent(t.review.gone);
    expect(screen.queryByTestId("document-changes")).toBeNull();
  });
});

describe("data after the access ends", () => {
  const show = () => act(async () => void document.dispatchEvent(new Event("visibilitychange")));

  it.each([
    ["an ended session", 401, "not_authenticated"],
    ["a removed membership", 404, "project_not_found"],
  ])("empties the page after %s when the person returns to the tab", async (_name, status, code) => {
    await open();
    fetchMock.mockImplementation(() => reply(status, { code }));
    await show();
    await waitFor(() => expect(screen.queryByTestId("project-detail")).toBeNull());
    expect(document.body.textContent).not.toContain("Бизнес сайт");
    if (status === 401) expect(router.replace).toHaveBeenCalledWith("/bg/konto/vhod");
  });

  it("empties a page restored from the browser's memory before the server answers", async () => {
    await open();
    fetchMock.mockImplementation(() => new Promise(() => undefined));
    await act(async () => void window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true })));
    expect(document.body.textContent).not.toContain("Бизнес сайт");
  });

  it("empties the list too", async () => {
    search = "";
    fetchMock.mockImplementation(() => reply(200, [DETAIL]));
    render(<DeliveryProjects locale="bg" />);
    expect(await screen.findByText("Бизнес сайт")).toBeInTheDocument();
    fetchMock.mockImplementation(() => reply(401, { code: "not_authenticated" }));
    await show();
    await waitFor(() => expect(screen.queryByText("Бизнес сайт")).toBeNull());
  });

  it("removes the project when an action or the documents say the access is gone", async () => {
    docs = () => reply(200, documents(since()));
    await open();
    const button = await screen.findByRole("button", { name: "Отбележи версия 3 като прегледана" });
    docs = () => reply(404, { code: "project_not_found" });
    fetchMock.mockImplementation(() => reply(404, { code: "project_not_found" }));
    await userEvent.setup().click(button);
    await waitFor(() => expect(screen.queryByTestId("project-detail")).toBeNull());
    expect(screen.getByRole("alert")).toHaveTextContent(projectTexts.bg.notFound);
  });

  it("asks for the documents together with the project, so the overview points to a decision that is there", async () => {
    docs = () => reply(200, documents(null));
    await open({ ...DETAIL, overview: { ...DETAIL.overview, expected_from_you: [] } });
    const user = userEvent.setup();
    const comment = within(await screen.findByTestId("document-comments")).getByRole("textbox");
    await user.type(comment, "Започнат коментар");
    expect(screen.queryByTestId("approval-request")).toBeNull();

    const next = documents(null);
    Object.assign(next.documents[0].versions[0], { approval: { id: "a1", version: 3, state: "pending", message: null, requested_at: "2026-11-10T11:00:00Z", decided_at: null, decision_note: null, decided_by: null } });
    docs = () => reply(200, next);
    fetchMock.mockImplementation(() => reply(200, DETAIL));
    await show();
    expect(await screen.findByTestId("approval-request")).toBeInTheDocument();
    expect(screen.getByTestId("project-expected")).toHaveTextContent("Решете за документа");
    expect(within(screen.getByTestId("document-comments")).getByRole("textbox")).toHaveValue("Започнат коментар");
  });

  it("keeps what is on the screen when only the connection is lost", async () => {
    await open();
    fetchMock.mockImplementation(() => Promise.reject(new TypeError("offline")));
    await show();
    expect(screen.getByTestId("project-detail")).toBeInTheDocument();
  });
});

describe("delivery texts", () => {
  const keys = (value: unknown, path = ""): string[] =>
    value && typeof value === "object" ? Object.entries(value).flatMap(([key, item]) => keys(item, `${path}.${key}`)) : [path];
  const placeholders = (value: unknown): string[] =>
    value && typeof value === "object" ? Object.values(value).flatMap(placeholders) : [String(value).match(/\{\w+\}/g)?.sort().join() ?? ""];

  it("have the same keys and placeholders in both languages, and no Cyrillic in English", () => {
    expect(keys(deliveryTexts.en)).toEqual(keys(deliveryTexts.bg));
    expect(placeholders(deliveryTexts.en)).toEqual(placeholders(deliveryTexts.bg));
    expect(JSON.stringify(deliveryTexts.en)).not.toMatch(/[А-Яа-я]/);
  });

  it("promise nothing and use no internal words", () => {
    for (const locale of locales)
      expect(JSON.stringify(deliveryTexts[locale])).not.toMatch(/€|\bлв\b|гаранти|guarantee|24\/7|\bSLA\b|flag|флаг|endpoint|token|токен|—/i);
  });
});
