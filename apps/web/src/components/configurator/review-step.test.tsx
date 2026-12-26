import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import ConfiguratorNotFound from "@/app/[locale]/konfigurator/not-found";
import { ConfiguratorEntry, resetConfiguratorEnabledCache } from "@/components/configurator/ConfiguratorEntry";
import { ProjectConfigurator } from "@/components/configurator/ProjectConfigurator";
import { getContent } from "@/content";
import { getDictionary } from "@/i18n";
import { totalCostTexts } from "@/i18n/total-cost";
import { CONFIGURATOR_MODEL_VERSION, type ConfiguratorAnswers, type ConfiguratorReview, type ReviewScope } from "@/lib/configurator";
import { REQUEST_TIMEOUT_MS, reviewConfiguration } from "@/lib/configurator-api";
import { ANSWER_TIMEOUT_MS } from "@/lib/once-value";
import { PRICE_SCHEDULE_VERSION } from "@/lib/prices";
import { resetSiteFlags } from "@/lib/use-site-flags";

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/bg/konfigurator" }));

const content = getContent("bg");
const t = content.configurator;
const x = t.explain;
const dict = getDictionary("bg");
const names = {
  packages: Object.fromEntries(Object.entries(content.projectPackages.packages).map(([key, item]) => [key, item.name])),
  services: Object.fromEntries(content.services.map((service) => [service.key, service.shortTitle])),
  carePlans: Object.fromEntries(Object.entries(content.carePlans.plans).map(([key, plan]) => [key, plan.name])),
};
const links = { packages: "/bg/proektni-paketi", pricing: "/bg/tseni", enquiry: "/bg/kontakti" };
const KEY = `acs.configurator.${CONFIGURATOR_MODEL_VERSION}`;

const STORE: ConfiguratorAnswers = {
  project_type: "online_store",
  pages: "up_to_5",
  products: "up_to_50",
  languages: "one",
  build: "new",
  content_migration: false,
  store_migration: false,
  features: ["shipping", "erp"],
  branding: "existing",
  design_level: "standard",
  accessibility: false,
  interactive_elements: false,
  operations: ["maintenance"],
  timeline: "flexible",
  budget_range: "undisclosed",
};

const band = (from: number, unit: "project" | "month" = "project") => ({ unit, from, typical: [from + 100, from + 200] as [number, number] });
const scope = (key: "minimal" | "extended", patch: Partial<ReviewScope>): ReviewScope => ({
  key,
  answers: { features: [], operations: [], design_level: "standard", interactive_elements: false },
  added: [],
  removed: [],
  package: "store_complete",
  delivery: "fixed_scope",
  items: [],
  unpriced: [],
  totals: { one_time_from: 1080, monthly_from: 0, primary_priced: true },
  ...patch,
});

/** A small stand-in for the server: the review follows the answers it was sent, the ERP has no price. */
function reviewOf(answers: ConfiguratorAnswers): ConfiguratorReview {
  const store = answers.project_type === "online_store";
  const erp = answers.features.includes("erp");
  const care = answers.operations.includes("maintenance");
  return {
    model_version: CONFIGURATOR_MODEL_VERSION,
    schedule_version: PRICE_SCHEDULE_VERSION,
    currency: "EUR",
    owner_approval: "pending",
    tax_treatment: "not_vat_registered",
    binding: false,
    package: store ? "store_complete" : "business_website",
    service: store ? "store_development" : "business_websites",
    delivery: "fixed_scope",
    items: [
      { kind: "package", key: store ? "store_complete" : "business_website", reason: "type", band: band(store ? 1080 : 810) },
      ...(erp ? [{ kind: "service" as const, key: "integrations", reason: "feature:erp", band: null }] : []),
      ...(care ? [{ kind: "care_plan" as const, key: "commerce", reason: "operation:maintenance", band: band(80, "month") }] : []),
    ],
    included: store ? ["shipping"] : [],
    unpriced: erp ? ["feature:erp"] : [],
    assumptions: [],
    exclusions: [],
    totals: { one_time_from: store ? 1080 : 810, monthly_from: care ? 80 : 0, primary_priced: true },
    human_review: { required: true, reasons: ["indicative_only"] },
    explanation: {
      why: store ? ["type_online_store", ...(erp ? ["feature:erp"] : [])] : ["type_business_website"],
      drivers: [
        { key: "package", effect: "published", item: store ? "store_complete" : "business_website", switches_package: false },
        ...(erp ? [{ key: "feature:erp", effect: "assessment" as const, item: null, switches_package: true }] : []),
        ...(care ? [{ key: "operation:maintenance", effect: "published" as const, item: "commerce", switches_package: false }] : []),
      ],
      open_questions: ["content_source", ...(erp ? ["integration_api"] : [])],
      scopes: [
        scope("minimal", { answers: { ...STORE, features: [], operations: [] }, removed: ["feature:shipping", ...(erp ? ["feature:erp"] : [])] }),
        scope("extended", { answers: { ...STORE, features: ["shipping", "erp", "analytics"] }, added: ["feature:analytics"], unpriced: ["feature:erp"], totals: { one_time_from: 1350, monthly_from: 80, primary_priced: true } }),
      ],
    },
  };
}

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const fetchMock = vi.fn();
let review: (answers: ConfiguratorAnswers) => Response | Promise<Response>;
let submit: () => Response;

const sentAnswers = () => fetchMock.mock.calls.filter(([url]) => url === "/api/public/configurator/review").map(([, init]) => JSON.parse(init.body as string).answers as ConfiguratorAnswers);

beforeEach(() => {
  window.sessionStorage.clear();
  window.sessionStorage.setItem(KEY, JSON.stringify(STORE));
  window.history.replaceState(null, "", "/bg/konfigurator#review");
  resetSiteFlags({});
  review = (answers) => json(200, reviewOf(answers));
  submit = () => json(201, { status: "received", reference: "AB12CD34", message: "ok" });
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    if (url === "/api/public/form-token") return json(200, { token: "tok-1" });
    if (url === "/api/public/configurator/review") return review(JSON.parse(init!.body as string).answers);
    if (url === "/api/public/configurator/submissions") return submit();
    return json(404, {});
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

async function open() {
  const user = userEvent.setup();
  render(<ProjectConfigurator locale="bg" texts={t} form={dict.form} validation={dict.validation} inquiry={dict.inquiry} names={names} privacyHref="/bg/poveritelnost" links={links} />);
  await screen.findByTestId(/review-result|review-error/);
  return user;
}
const plain = (node: HTMLElement) => (node.textContent ?? "").replace(/\s/g, " ");

describe("the explanation of a review", () => {
  it("answers the three questions from what the server returned", async () => {
    await open();
    const box = screen.getByTestId("review-explanation");
    expect(within(box).getAllByRole("heading").map((node) => node.textContent)).toEqual(["Защо този вариант?", "Какво променя цената?", "Какво още трябва да уточним?"]);
    expect(within(box).getByText(x.why.feature.replace("{feature}", t.questions.features.options.erp))).toBeInTheDocument();
    const erp = box.querySelector<HTMLElement>('[data-key="feature:erp"][data-effect]')!;
    expect(erp).toHaveTextContent(x.drivers.effects.assessment);
    expect(erp).toHaveTextContent(x.drivers.switches);
    expect(plain(box.querySelector<HTMLElement>('[data-key="operation:maintenance"]')!)).toMatch(/от 80 € на месец/);
    expect(within(box).getByText(x.open.labels.integration_api)).toBeInTheDocument();
    expect(box.textContent).not.toMatch(/\d+\s*(дни|седмици|месеца)/);
  });

  it("compares the smaller and the larger scope and changes nothing before one is chosen", async () => {
    const user = await open();
    const comparison = screen.getByTestId("scope-comparison");
    const extended = comparison.querySelector<HTMLElement>('[data-scope="extended"]')!;
    expect(plain(extended)).toContain("от 1350 €");
    expect(extended).toHaveTextContent(t.questions.features.options.analytics);
    expect(sentAnswers()).toHaveLength(1);

    await user.click(within(comparison.querySelector<HTMLElement>('[data-scope="minimal"]')!).getByRole("button"));
    await screen.findByTestId("review-result");
    expect(sentAnswers().at(-1)).toEqual({ ...STORE, features: [], operations: [] });
    await user.click(await screen.findByRole("button", { name: x.scopes.undo }));
    await waitFor(() => expect(sentAnswers().at(-1)).toEqual(STORE));
    expect(screen.queryByTestId("scope-applied")).not.toBeInTheDocument();
  });
});

describe("changing one condition", () => {
  it("keeps every other answer, asks the server again and shows what it was before", async () => {
    const user = await open();
    await user.click(within(screen.getByTestId("change-condition")).getByRole("checkbox", { name: t.questions.operations.options.maintenance, hidden: true }));
    await waitFor(() => expect(sentAnswers()).toHaveLength(2));
    expect(sentAnswers()[1]).toEqual({ ...STORE, operations: [] });
    expect(plain(await screen.findByTestId("review-before"))).toMatch(/Преди промяната.*от 1080 € \+ от 80 € на месец/);
  });

  it("another project type and back brings the answers that did not apply", async () => {
    const user = await open();
    const type = screen.getByLabelText(t.questions.project_type.label);
    await user.selectOptions(type, "business_website");
    await waitFor(() => expect(sentAnswers()).toHaveLength(2));
    expect(sentAnswers()[1]).toMatchObject({ project_type: "business_website", products: "none", features: ["erp"], operations: ["maintenance"] });
    expect(screen.getByTestId("set-aside")).toHaveTextContent(t.questions.features.options.shipping);
    await user.selectOptions(screen.getByLabelText(t.questions.project_type.label), "online_store");
    await waitFor(() => expect(sentAnswers()).toHaveLength(3));
    expect(sentAnswers()[2]).toEqual(STORE);
  });

  it("asks for an answer the new project type needs instead of guessing it", async () => {
    window.sessionStorage.setItem(KEY, JSON.stringify({ ...STORE, project_type: "business_website", products: "none", features: ["erp"] }));
    const user = await open();
    await user.selectOptions(screen.getByLabelText(t.questions.project_type.label), "online_store");
    expect(screen.queryByTestId("review-result")).not.toBeInTheDocument(); // no price of the earlier choice
    const products = screen.getByLabelText(t.questions.products.label);
    expect(products).toHaveAccessibleDescription(x.change.missing);
    expect(sentAnswers()).toHaveLength(1);
    await user.selectOptions(products, "up_to_50");
    await screen.findByTestId("review-result");
    expect(sentAnswers().at(-1)).toMatchObject({ project_type: "online_store", products: "up_to_50", features: ["erp"] });
  });
});

describe("when something is missing or has changed", () => {
  it("switched off after the page was opened: says so, offers the public pages and keeps the answers", async () => {
    review = () => json(404, { code: "not_found" });
    const user = await open();
    expect(screen.getByTestId("review-error")).toHaveTextContent(t.errors.unavailable);
    const ways = within(screen.getByTestId("configurator-other-ways"));
    expect(ways.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([links.enquiry, links.packages, links.pricing]);
    expect(JSON.parse(window.sessionStorage.getItem(KEY)!)).toMatchObject(STORE);
    review = (answers) => json(200, reviewOf(answers));
    await user.click(screen.getByRole("button", { name: x.retry }));
    await screen.findByTestId("review-result");
    expect(screen.queryByTestId("configurator-other-ways")).not.toBeInTheDocument();
  });

  it("a package this page does not know is not shown with a missing name", async () => {
    review = (answers) => json(200, { ...reviewOf(answers), package: "store_new" });
    await open();
    expect(screen.getByTestId("review-error")).toHaveTextContent(t.errors.unknownPackage);
    expect(screen.queryByTestId("review-result")).not.toBeInTheDocument();
    expect(screen.queryByTestId("configurator-quote")).not.toBeInTheDocument();
  });

  it("newer prices on the server are named", async () => {
    review = (answers) => json(200, { ...reviewOf(answers), schedule_version: "2027-01-15.1" });
    await open();
    expect(screen.getByTestId("review-newer-prices")).toHaveTextContent(x.newerPrices);
  });

  it("an API without explanations still gives the review", async () => {
    review = (answers) => json(200, { ...reviewOf(answers), explanation: undefined });
    await open();
    expect(screen.getByTestId("review-items")).toBeInTheDocument();
    expect(screen.queryByTestId("review-explanation")).not.toBeInTheDocument();
  });

  it("prices that changed before sending: nothing is sent, the new guide is shown and the form keeps its text", async () => {
    const user = await open();
    const form = screen.getByTestId("configurator-quote-form");
    await user.type(within(form).getByLabelText(/Име и фамилия/), "Тест Потребител");
    await user.type(within(form).getByLabelText(/Фирма/), "Пример ООД");
    await user.type(within(form).getByLabelText(/Имейл/), "test@example.com");
    await user.click(within(form).getByRole("checkbox", { name: /Запознах се с/ }));
    submit = () => json(409, { code: "price_schedule_changed" });
    review = (answers) => json(200, { ...reviewOf(answers), schedule_version: "2027-01-15.1", totals: { one_time_from: 1200, monthly_from: 80, primary_priced: true } });
    await user.click(within(form).getByRole("button", { name: dict.form.submit }));
    expect(await within(form).findByText(t.errors.pricesChanged)).toBeInTheDocument();
    expect(plain(screen.getByTestId("review-totals"))).toContain("1200 €");
    expect(within(form).getByLabelText(/Фирма/)).toHaveValue("Пример ООД");
    submit = () => json(201, { status: "received", reference: "AB12CD34", message: "ok" });
    await user.click(within(form).getByRole("button", { name: dict.form.submit }));
    await screen.findByTestId("configurator-quote-form-sent");
    const bodies = fetchMock.mock.calls.filter(([url]) => url === "/api/public/configurator/submissions").map(([, init]) => JSON.parse(init.body as string));
    expect(bodies.map((body) => body.schedule_version)).toEqual([PRICE_SCHEDULE_VERSION, "2027-01-15.1"]);
    expect(bodies[0].submission_id).not.toBe(bodies[1].submission_id);
  });

  it("a request that hangs ends in a message", async () => {
    vi.useFakeTimers();
    try {
      fetchMock.mockImplementation((_url: string, init: RequestInit) => new Promise((_, reject) => init.signal!.addEventListener("abort", () => reject(new Error("aborted")))));
      const result = reviewConfiguration(STORE);
      await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);
      expect(await result).toEqual({ ok: false, kind: "failed" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("a flag address that does not answer leaves the page without the entry", async () => {
    vi.useFakeTimers();
    try {
      resetConfiguratorEnabledCache();
      fetchMock.mockImplementation(() => new Promise(() => undefined));
      render(<ConfiguratorEntry href="/bg/konfigurator" label="Конфигурирайте" />);
      await act(() => vi.advanceTimersByTimeAsync(ANSWER_TIMEOUT_MS));
      expect(screen.queryByTestId("configurator-entry")).not.toBeInTheDocument();
    } finally {
      vi.useRealTimers();
      resetConfiguratorEnabledCache();
    }
  });

  it("the switched-off page leads to the public pages", () => {
    render(<ConfiguratorNotFound />);
    expect(document.title).toContain(x.closed.title);
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/bg/kontakti", "/bg/proektni-paketi", "/bg/tseni"]);
  });
});

describe("total cost of the configured project", () => {
  const texts = totalCostTexts.bg;

  it("is not there while it is switched off", async () => {
    await open();
    expect(screen.queryByTestId("review-total-cost")).not.toBeInTheDocument();
  });

  it("store + ERP without a price + support: a known part, the missing items, and no old sum after a change", async () => {
    resetSiteFlags({ totalCost: true });
    const user = await open();
    const box = () => within(screen.getByTestId("review-total-cost"));
    expect(box().getByTestId("total-cost-title")).toHaveTextContent("Известна част за 12 месеца");
    expect(box().getByTestId("total-cost-result")).toHaveAttribute("data-known", String(1080 + 12 * 80));
    expect(box().getByTestId("total-cost-missing")).toHaveTextContent(names.services.integrations);
    const line = (id: string) => within(document.querySelector<HTMLElement>(`[data-line="${id}"]`)!);
    expect(line("package:store_complete").getByText(texts.needs.required)).toBeInTheDocument();
    expect(line("package:store_complete").getByRole("link", { name: new RegExp(texts.contents.more) })).toHaveAttribute("href", "/bg/proektni-paketi#store_complete");
    expect(line("care:commerce").getByText(texts.needs.optional)).toBeInTheDocument();
    await user.click(box().getByRole("radio", { name: "24 месеца" }));
    expect(box().getByTestId("total-cost-result")).toHaveAttribute("data-known", String(1080 + 24 * 80));

    await user.click(box().getByRole("checkbox", { name: texts.form.includeSupport }));
    expect(box().getByTestId("total-cost-result")).toHaveAttribute("data-known", "1080");

    await user.click(within(screen.getByTestId("change-condition")).getByRole("checkbox", { name: t.questions.features.options.erp, hidden: true }));
    await waitFor(() => expect(sentAnswers()).toHaveLength(2));
    await screen.findByTestId("review-total-cost");
    expect(box().getByTestId("total-cost-result")).toHaveAttribute("data-horizon", "24"); // the period stays, and so does the choice to leave the support out
    expect(box().getByRole("checkbox", { name: texts.form.includeSupport })).not.toBeChecked();
    expect(box().getByTestId("total-cost-missing")).not.toHaveTextContent(names.services.integrations);
  });
});
