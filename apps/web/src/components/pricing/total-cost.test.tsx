import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { OptionalJumpLink } from "@/components/pricing/OptionalJumpLink";
import { TotalCostCalculator, type CostNames } from "@/components/pricing/TotalCostCalculator";
import { getContent } from "@/content";
import { getDictionary } from "@/i18n";
import type { Locale } from "@/i18n/config";
import { totalCostTexts } from "@/i18n/total-cost";
import { CARE_PLAN_PRICES, SERVICE_PRICES } from "@/lib/prices";
import { clearBrief, resetBriefStore } from "@/lib/project-brief-store";
import { EMPTY_SELECTION, TOTAL_COST_ANCHOR } from "@/lib/total-cost";
import { costContents } from "@/lib/total-cost-contents";
import { readCostSelection, setCostSelection } from "@/lib/total-cost-store";
import { resetSiteFlags } from "@/lib/use-site-flags";

vi.mock("next/navigation", () => ({ usePathname: () => "/bg/tseni" }));

const t = totalCostTexts.bg;
const namesFor = (locale: Locale): CostNames => {
  const content = getContent(locale);
  const names = (items: Record<string, { name: string }>) => Object.fromEntries(Object.entries(items).map(([key, item]) => [key, item.name]));
  return {
    packages: names(content.projectPackages.packages),
    services: Object.fromEntries(content.services.map((service) => [service.key, service.shortTitle])),
    carePlans: names(content.carePlans.plans),
    aiLevels: Object.fromEntries(content.aiManaged.packages.items.map((item) => [item.key, item.name])),
  } as CostNames;
};
const mount = (locale: Locale = "bg") => render(<TotalCostCalculator locale={locale} names={namesFor(locale)} contents={costContents(locale)} priceNote={getDictionary(locale).prices.note} quoteHref="/bg/kontakti?tip=oferta" careGuideHref="/bg/paketi#care-guide" />);
const result = () => screen.getByTestId("total-cost-result");

beforeEach(async () => {
  window.sessionStorage.clear();
  resetBriefStore();
  await clearBrief();
  setCostSelection(EMPTY_SELECTION);
  resetSiteFlags({ totalCost: true });
});

describe("total cost calculator", () => {
  it("draws nothing while it is switched off", () => {
    resetSiteFlags({});
    expect(mount().container).toBeEmptyDOMElement();
  });

  it("asks for a choice first and shows no amount before it", () => {
    mount();
    expect(screen.getByTestId("total-cost-empty")).toHaveTextContent(t.form.empty);
    expect(screen.queryByTestId("total-cost-result")).not.toBeInTheDocument();
  });

  it("project + support over a period: a starting sum, the missing items, an own assumption, and without the support", async () => {
    const user = userEvent.setup();
    mount();
    await user.selectOptions(screen.getByLabelText(t.form.package), "business_website");
    await user.click(screen.getByRole("checkbox", { name: /Website Care/ }));
    const project = SERVICE_PRICES.business_websites.bg.from;
    const month = CARE_PLAN_PRICES.website.bg.from;
    expect(result()).toHaveAttribute("data-known", String(project + 12 * month));
    expect(screen.getByTestId("total-cost-title")).toHaveTextContent("Известна част за 12 месеца");
    expect(screen.getByTestId("total-cost-known")).toHaveTextContent(/^от /);
    expect(within(screen.getByTestId("total-cost-missing")).getAllByRole("listitem").map((item) => item.textContent)).toEqual([t.externals.hosting, t.externals.domain]);

    await user.click(screen.getByRole("radio", { name: "24 месеца" }));
    const domain = screen.getByRole("textbox", { name: /Домейн/ });
    await user.type(domain, "60,5");
    expect(domain).toHaveFocus();
    expect(result()).toHaveAttribute("data-known", String(project + 24 * month + 2 * 60.5));
    expect(document.querySelector('[data-line="external:domain"]')).toHaveTextContent(t.origins.own);

    await user.clear(domain);
    await user.type(domain, "0");
    expect(domain).toHaveAccessibleDescription(t.own.invalid);
    expect(result()).toHaveAttribute("data-unknown", "2"); // zero is not taken as a price

    await user.click(screen.getByRole("button", { name: `${t.own.drop}: ${t.externals.hosting}` }));
    await user.click(screen.getByRole("button", { name: `${t.own.drop}: ${t.externals.domain}` }));
    expect(screen.getByTestId("total-cost-title")).toHaveTextContent("Общо за 24 месеца");
    expect(screen.getByTestId("total-cost-known")).toHaveTextContent(/^от /); // still starting prices
    await user.click(screen.getByRole("button", { name: `${t.own.restore}: ${t.externals.hosting}` }));
    expect(result()).toHaveAttribute("data-unknown", "1");

    await user.click(screen.getByRole("button", { name: t.form.removeSupport }));
    expect(result()).toHaveAttribute("data-known", String(project));
    expect(screen.queryByRole("button", { name: t.form.removeSupport })).not.toBeInTheDocument();
  });

  it("a package without a published price has no sum at all", async () => {
    const user = userEvent.setup();
    mount();
    await user.selectOptions(screen.getByLabelText(t.form.package), "landing_page");
    expect(screen.getByTestId("total-cost-known")).toHaveTextContent(t.result.nothingKnown);
    expect(result().textContent).not.toMatch(/(^|\D)0\s*€/);
  });

  it("says what is not counted twice, and asks for a quote with the usual form", async () => {
    const user = userEvent.setup();
    mount();
    await user.selectOptions(screen.getByLabelText(t.form.package), "store_complete");
    await user.click(screen.getByRole("checkbox", { name: new RegExp(namesFor("bg").services.payments_subscriptions) }));
    expect(screen.getByTestId("total-cost-skipped")).toHaveTextContent(namesFor("bg").packages.store_complete);
    expect(screen.getByRole("link", { name: t.quote })).toHaveAttribute("href", "/bg/kontakti?tip=oferta");
    expect(screen.getByText(new RegExp(t.notOffer.slice(0, 30)))).toBeInTheDocument();
  });

  it.each(["bg", "en"] as const)("%s: every line says in words whether it is needed, and the package shows what it includes", async (locale) => {
    const user = userEvent.setup();
    const words = totalCostTexts[locale];
    const content = getContent(locale).projectPackages.packages.business_website;
    setCostSelection({ ...EMPTY_SELECTION, package: "business_website", services: ["seo"], carePlans: ["website"] });
    mount(locale);
    const line = (id: string) => document.querySelector<HTMLElement>(`[data-line="${id}"]`)!;
    expect(within(line("package:business_website")).getByText(words.needs.required)).toBeInTheDocument();
    for (const id of ["service:seo", "care:website"]) expect(within(line(id)).getByText(words.needs.optional), id).toBeInTheDocument();
    for (const id of ["external:hosting", "external:domain"]) expect(within(line(id)).getByText(words.needs.required), id).toBeInTheDocument();
    expect(screen.getByText(new RegExp(words.needsNote.slice(1, 30)))).toBeInTheDocument();

    const contents = within(within(line("package:business_website")).getByTestId("total-cost-contents"));
    const first = contents.getByText(content.includes[0]);
    expect(first).not.toBeVisible();
    await user.click(contents.getByText(words.contents.title.replace("{item}", content.name)));
    expect(first).toBeVisible();
    for (const item of [...content.includes, ...content.excludes]) expect(contents.getByText(item)).toBeInTheDocument();
    expect(contents.getByRole("link")).toHaveAttribute("href", locale === "bg" ? "/bg/proektni-paketi#business_website" : "/en/project-packages#business_website");
    // What is not included has no price here, so it cannot enter the sum.
    expect(result()).toHaveAttribute("data-known", String(SERVICE_PRICES.business_websites.bg.from + SERVICE_PRICES.seo.bg.from * (SERVICE_PRICES.seo.unit === "month" ? 12 : 1) + 12 * CARE_PLAN_PRICES.website.bg.from));
    expect(within(line("external:hosting")).queryByTestId("total-cost-contents")).not.toBeInTheDocument();
  });

  it("the page of the packages links to it only while it is switched on", () => {
    const link = <OptionalJumpLink flag="totalCost" page="/bg/tseni" anchor={TOTAL_COST_ANCHOR}>{t.jump}</OptionalJumpLink>;
    const { unmount } = render(link);
    expect(screen.getByRole("link", { name: t.jump })).toHaveAttribute("href", "/bg/tseni#total-cost");
    unmount();
    resetSiteFlags({});
    expect(render(link).container).toBeEmptyDOMElement();
  });

  it("puts nothing into the address or the browser storage, and hands over closed keys and numbers only", async () => {
    resetSiteFlags({ totalCost: true, projectBrief: true });
    const user = userEvent.setup();
    mount();
    await user.selectOptions(screen.getByLabelText(t.form.package), "business_website");
    await user.type(screen.getByRole("textbox", { name: /Хостинг/ }), "20");
    expect(window.location.search + window.location.hash).toBe("");
    expect(window.sessionStorage.length + window.localStorage.length).toBe(0);
    await user.click(await screen.findByRole("button", { name: t.brief }));
    const stored = JSON.parse(window.sessionStorage.getItem("acs:brief:v1")!);
    const item = (stored.brief ?? stored).items[0];
    expect(item.tool).toBe("total_cost");
    expect(item.facts.own_amounts.value).toBe(1);
    expect(item.facts.unknown_items.value).toEqual(["external_domain"]);
  });

  it("shows the same selection in English", () => {
    setCostSelection({ ...EMPTY_SELECTION, package: "business_website" });
    mount("en");
    expect(screen.getByTestId("total-cost-title")).toHaveTextContent("Known part for 12 months");
    expect(screen.getByTestId("total-cost").textContent).not.toMatch(/[а-я]{3}/i);
    expect(readCostSelection().package).toBe("business_website");
  });
});
