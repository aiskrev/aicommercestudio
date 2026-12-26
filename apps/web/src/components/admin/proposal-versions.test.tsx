import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CrmFeaturesProvider } from "@/components/admin/CrmFeaturesContext";
import { ProposalsPanel } from "@/components/admin/Opportunity";
import { QuotationPanel } from "@/components/admin/QuotationPanel";
import { adminDictionaries } from "@/i18n/admin";
import { proposalTexts } from "@/i18n/admin/proposals";
import { ApiError } from "@/lib/admin-api";
import { contentToText, type Proposal, type ProposalContent, textToContent } from "@/lib/opportunity-types";

const fetchMock = vi.fn();
vi.mock("@/lib/admin-api", async (original) => ({
  ...(await original<typeof import("@/lib/admin-api")>()),
  adminFetch: (path: string, init?: RequestInit) => fetchMock(path, init),
}));

const t = adminDictionaries.bg;
const x = proposalTexts.bg;
const content: ProposalContent = {
  scope: "Обхват",
  deliverables: ["Доклад"],
  assumptions: [],
  exclusions: [],
  dependencies: [],
  responsibilities: [],
  acceptance_criteria: [],
  milestones: [],
  risks: [],
  commercial: { pricing_basis: "Фиксирана", payment_terms: "", validity: "", notes: "" },
};
const meta = (number: number) => ({ number, origin: "human" as const, change_note: null, author: "Админ", created_at: "2026-11-02T10:00:00Z", changed_sections: ["need" as const, "scope" as const] });
const proposal: Proposal = {
  id: "p1",
  lead_id: "l1",
  kind: "proposal",
  title: "Оферта",
  status: "draft",
  current_version: 2,
  revision: 4,
  created_by: "Админ",
  decided_by: null,
  decision_note: null,
  approved_version: null,
  approved_at: null,
  supersedes_id: null,
  created_at: "2026-11-02T10:00:00Z",
  updated_at: "2026-11-02T10:00:00Z",
  versions: [meta(1), meta(2)],
  latest: { ...meta(2), content, findings: [], missing_sections: ["need", "support"], internal_notes: "Бюджет около 5000" },
};

function mount(data: Proposal, documents: boolean) {
  const previous = fetchMock.getMockImplementation();
  fetchMock.mockImplementation(async (path: string, init?: RequestInit) => {
    if (path.endsWith("/quotation")) throw new ApiError(404, "Not found", {}, "not_found");
    if (path === "/api/admin/leads/l1/proposals") return [data];
    return previous ? previous(path, init) : data;
  });
  render(
    <CrmFeaturesProvider value={{ today: false, proposal_documents: documents }}>
      <ProposalsPanel leadId="l1" />
    </CrmFeaturesProvider>,
  );
}
const open = async () => fireEvent.click(await screen.findByRole("button", { name: /Оферта · Оферта/ }));

afterEach(() => fetchMock.mockReset());

describe("proposal with the added sections", () => {
  it("looks and saves as before while they are switched off", async () => {
    mount({ ...proposal, latest: { ...proposal.latest, internal_notes: "" } }, false);
    await open();
    expect(screen.queryByLabelText(x.sections.need)).toBeNull();
    expect(screen.queryByLabelText(x.notes)).toBeNull();
    expect(screen.queryByTestId("proposal-documents")).toBeNull();
    fireEvent.change(screen.getByLabelText(t.proposals.changeNote), { target: { value: "Промяна" } });
    fireEvent.click(screen.getByRole("button", { name: t.proposals.saveVersion }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([path]) => String(path).endsWith("/versions"))).toBe(true));
    const sent = JSON.parse(fetchMock.mock.calls.find(([path]) => String(path).endsWith("/versions"))![1].body);
    expect(sent).toEqual({ expected_revision: 4, content, change_note: "Промяна" });
  });

  it("keeps staff notes out of the content and names what is missing", async () => {
    mount(proposal, true);
    await open();
    expect(screen.getByTestId("proposal-missing")).toHaveTextContent("Нужда на клиента, Поддръжка след предаването");
    fireEvent.change(screen.getByLabelText(x.sections.need), { target: { value: "По-малко ръчна работа" } });
    fireEvent.change(screen.getByLabelText(t.proposals.changeNote), { target: { value: "Нужда" } });
    fireEvent.click(screen.getByRole("button", { name: t.proposals.saveVersion }));
    await waitFor(() => expect(fetchMock.mock.calls.some(([path]) => String(path).endsWith("/versions"))).toBe(true));
    const sent = JSON.parse(fetchMock.mock.calls.find(([path]) => String(path).endsWith("/versions"))![1].body);
    expect(sent.content).toEqual({ ...content, need: "По-малко ръчна работа" });
    expect(sent.internal_notes).toBe("Бюджет около 5000");
    expect(JSON.stringify(sent.content)).not.toContain("5000");
  });

  it("offers the client's document and the staff one apart", async () => {
    mount(proposal, true);
    await open();
    const links = within(screen.getByTestId("proposal-documents")).getAllByRole("link");
    expect(links.map((link) => link.getAttribute("href"))).toEqual(["client", "internal"].map((audience) => `/api/admin/leads/l1/proposals/p1/document?version=2&audience=${audience}`));
  });

  it("shows the difference by price, date and scope", async () => {
    fetchMock.mockImplementation(async () => ({
      from_version: 1,
      to_version: 2,
      changes: [
        { group: "price", section: "commercial", field: "pricing_basis", before: "1 000 €", after: "1 200 €", added: [], removed: [], reordered: false },
        { group: "date", section: "milestones", field: "indicative_timing", before: null, after: null, added: [{ label: "Етап 1", text: "март" }], removed: [{ label: "Етап 1", text: "февруари" }], reordered: false },
        { group: "scope", section: "deliverables", field: null, before: null, after: null, added: [], removed: [], reordered: true },
      ],
    }));
    mount(proposal, false);
    await open();
    fireEvent.click(screen.getByRole("button", { name: x.compare.run }));
    const diff = await screen.findByTestId("proposal-diff");
    expect([...diff.querySelectorAll("[data-group]")].map((node) => node.getAttribute("data-group"))).toEqual(["price", "date", "scope"]);
    expect(diff).toHaveTextContent("1 000 €");
    expect(diff).toHaveTextContent("Етап 1: март");
    expect(diff).toHaveTextContent(x.compare.reordered);
    expect(fetchMock).toHaveBeenCalledWith("/api/admin/leads/l1/proposals/p1/diff?from=1&to=2", undefined);
  });

  it("never shows the difference of versions that are no longer chosen", async () => {
    const answers = new Map<string, { resolve: (value: unknown) => void; reject: (reason: unknown) => void }>();
    fetchMock.mockImplementation((path: string) => new Promise((resolve, reject) => answers.set(path.split("?")[1], { resolve, reject })));
    const result = (before: string) => ({ from_version: 1, to_version: 2, changes: [{ group: "price", section: "commercial", field: "pricing_basis", before, after: "нова цена", added: [], removed: [], reordered: false }] });
    mount({ ...proposal, current_version: 3, versions: [meta(1), meta(2), meta(3)] }, false);
    await open();
    const compare = within(screen.getByTestId("proposal-compare"));
    const run = () => fireEvent.click(compare.getByRole("button", { name: x.compare.run }));
    run();
    fireEvent.change(compare.getByLabelText(x.compare.from), { target: { value: "1" } });
    await act(async () => answers.get("from=2&to=3")!.resolve(result("цена от версия 2")));
    expect(screen.queryByTestId("proposal-diff")).toBeNull();

    run();
    fireEvent.change(compare.getByLabelText(x.compare.to), { target: { value: "2" } });
    run();
    await act(async () => answers.get("from=1&to=2")!.resolve(result("цена от версия 1")));
    await act(async () => answers.get("from=1&to=3")!.reject(new ApiError(500, "Стара грешка")));
    expect(screen.getByTestId("proposal-diff")).toHaveTextContent("цена от версия 1");
    expect(compare.queryByRole("alert")).toBeNull();
  });

  it("starts a new version of an approved proposal without changing it", async () => {
    fetchMock.mockImplementation(async () => ({ ...proposal, id: "p2", supersedes_id: "p1" }));
    mount({ ...proposal, status: "approved", approved_version: 2, approved_at: "2026-11-03T10:00:00Z" }, true);
    await open();
    expect(screen.getByLabelText(t.proposals.sections.scope)).toHaveAttribute("readonly");
    fireEvent.click(screen.getByRole("button", { name: x.revise.action }));
    expect(await screen.findByText(x.revise.created)).toBeInTheDocument();
    const [, init] = fetchMock.mock.calls.find(([path]) => path === "/api/admin/leads/l1/proposals/p1/revise")!;
    expect(JSON.parse(init.body)).toEqual({ expected_revision: 4 });
  });

  it("round-trips the added sections", () => {
    const full = { ...content, need: "Нужда", facts: ["Факт"], support: ["Поддръжка"], questions: ["Въпрос?"] };
    expect(textToContent(contentToText(full), full.commercial)).toEqual(full);
    expect(textToContent(contentToText(content), content.commercial)).toEqual(content);
  });
});

describe("two open quotations", () => {
  const live = { id: "q2", proposal_id: "p1", version_number: 2, status: "published", locale: "bg", valid_until: null, published_by: "Админ", published_at: "2026-11-03T10:00:00Z", first_viewed_at: null, last_viewed_at: null, view_count: 0, decided_at: null, decision_name: null, decision_note: null, withdrawn_at: null, withdrawal_note: null, revision: 1 };
  const panel = () => render(<QuotationPanel leadId="l1" proposalId="p1" proposalRevision={4} approved />);
  const answer = (code: string) =>
    fetchMock.mockImplementation(async (path: string, init?: RequestInit) => {
      if (path.includes("/projects")) throw new ApiError(404, "Not found", {}, "not_found");
      if (init?.method !== "POST") return null;
      if (!JSON.parse(String(init.body)).other_live) throw new ApiError(409, "other", {}, code);
      return { token: "k".repeat(43), quotation: live };
    });

  it("asks what happens to the open one and sends the choice", async () => {
    answer("other_quotation_live");
    panel();
    fireEvent.click(await screen.findByRole("button", { name: t.quotation.publish }));
    const question = await screen.findByTestId("quotation-other");
    expect(question).toHaveTextContent(x.otherLive.other_quotation_live);
    fireEvent.click(within(question).getByRole("button", { name: x.otherLive.replace }));
    expect(await screen.findByTestId("quotation-link")).toBeInTheDocument();
    const sent = fetchMock.mock.calls.filter(([, init]) => init?.method === "POST").map(([, init]) => JSON.parse(init.body));
    expect(sent.map((entry) => entry.other_live)).toEqual([undefined, "replace"]);
  });

  it("never offers to replace a version the client has accepted", async () => {
    answer("earlier_accepted");
    panel();
    fireEvent.click(await screen.findByRole("button", { name: t.quotation.publish }));
    const question = await screen.findByTestId("quotation-other");
    expect(within(question).queryByRole("button", { name: x.otherLive.replace })).toBeNull();
    expect(within(question).getByRole("button", { name: x.otherLive.keep })).toBeInTheDocument();
  });

  it("says that a replaced quotation no longer takes an answer and offers no new link for it", async () => {
    fetchMock.mockImplementation(async (path: string) => {
      if (path.includes("/projects")) throw new ApiError(404, "Not found", {}, "not_found");
      return path.endsWith("/quotation") ? { ...live, status: "superseded" } : null;
    });
    panel();
    expect(await screen.findByTestId("quotation-state")).toHaveTextContent(x.replaced);
    expect(screen.getByText(x.replacedLine)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: t.quotation.publishAgain })).toBeNull();
  });
});
