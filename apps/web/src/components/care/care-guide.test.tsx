import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { CareGuide } from "@/components/care/CareGuide";
import { getContent } from "@/content";
import { careGuideTexts } from "@/i18n/care-guide";
import { registerAnalyticsSink } from "@/lib/analytics";
import { careScopes } from "@/lib/care-scopes";
import { EMPTY_SELECTION } from "@/lib/total-cost";
import { readCostSelection, setCostSelection } from "@/lib/total-cost-store";
import { resetSiteFlags } from "@/lib/use-site-flags";

vi.mock("next/navigation", () => ({ usePathname: () => "/bg/paketi" }));

const content = getContent("bg");
const t = careGuideTexts.bg;
const mount = () => render(<CareGuide locale="bg" scopes={careScopes(content)} />);
const choose = (user: ReturnType<typeof userEvent.setup>, question: string, option: string) => user.click(within(screen.getByRole("group", { name: question })).getByRole("radio", { name: option }));
const see = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole("button", { name: t.submit }));

beforeEach(() => {
  setCostSelection(EMPTY_SELECTION);
  resetSiteFlags({ careGuide: true });
});

describe("care guide", () => {
  it("draws nothing while it is switched off", () => {
    resetSiteFlags({});
    expect(mount().container).toBeEmptyDOMElement();
  });

  it("asks only for the first two answers and leads the keyboard to the missing one", async () => {
    const user = userEvent.setup();
    mount();
    await choose(user, t.questions.need.label, t.questions.need.options.ongoing);
    await see(user);
    expect(screen.getByRole("group", { name: t.questions.system.label })).toHaveAccessibleDescription(t.missing);
    expect(screen.getByRole("radio", { name: t.questions.system.options.website })).toHaveFocus();
    expect(screen.queryByTestId("care-result")).not.toBeInTheDocument();
  });

  it("a store with an ERP: the plan, why, what is in it, what is open, and the way to the total", async () => {
    resetSiteFlags({ careGuide: true, totalCost: true });
    const events: unknown[] = [];
    const remove = registerAnalyticsSink((event) => events.push({ ...event }));
    const user = userEvent.setup();
    mount();
    await choose(user, t.questions.need.label, t.questions.need.options.ongoing);
    await choose(user, t.questions.system.label, t.questions.system.options.store);
    await choose(user, t.questions.platform.label, t.questions.platform.options.supported);
    await choose(user, t.questions.integrations.label, t.questions.integrations.options.some);
    await see(user);
    remove();
    // Only the kind of the outcome, never an answer.
    expect(events).toEqual([{ name: "care_guide_completed", tool: "funnel", locale: "bg" }]);
    const result = screen.getByTestId("care-result");
    expect(result).toHaveAttribute("data-outcome", "care");
    expect(screen.getByTestId("care-result-title")).toHaveFocus();
    expect(screen.getByTestId("care-result-title")).toHaveTextContent("Commerce Care");
    expect(screen.getByTestId("care-reasons")).toHaveTextContent(t.reasons.integrations_plan);
    expect(screen.getByTestId("care-open-points")).toHaveTextContent(t.openPoints.response_time);
    expect(screen.getByTestId("care-alternative")).toHaveTextContent("Automation Care");
    for (const item of content.carePlans.plans.commerce.covers) expect(screen.getByTestId("care-included")).toHaveTextContent(item);
    expect(screen.getByTestId("care-excluded")).toHaveTextContent(content.carePlans.plans.commerce.excludes);
    expect(screen.getByTestId("care-separate")).toHaveTextContent("Абонамент на платформата");
    expect(screen.getByTestId("care-clarify")).toHaveTextContent(content.carePlans.responseValue);
    expect(screen.getByRole("link", { name: t.contact })).toHaveAttribute("href", "/bg/kontakti?usluga=maintenance");

    const total = screen.getByRole("link", { name: t.totalCost });
    expect(total).toHaveAttribute("href", "/bg/tseni#total-cost");
    total.addEventListener("click", (event) => event.preventDefault());
    await user.click(total);
    expect(readCostSelection().carePlans).toEqual(["commerce"]);

    // Another answer removes the old result at once.
    await choose(user, t.questions.need.label, t.questions.need.options.repair);
    expect(screen.queryByTestId("care-result")).not.toBeInTheDocument();
  });

  it.each([
    ["bg", "/bg/kontakti?usluga=security_performance"],
    ["en", "/en/contact?service=security_performance"],
  ] as const)("only a review of security and speed leads to its own plan, in %s", async (locale, contact) => {
    const user = userEvent.setup();
    const words = careGuideTexts[locale];
    const plans = getContent(locale).carePlans.plans;
    render(<CareGuide locale={locale} scopes={careScopes(getContent(locale))} />);
    await choose(user, words.questions.need.label, words.questions.need.options.ongoing);
    expect(screen.queryByRole("group", { name: words.questions.focus.label })).not.toBeInTheDocument();
    await choose(user, words.questions.system.label, words.questions.system.options.website);
    await choose(user, words.questions.focus.label, words.questions.focus.options.review);
    await choose(user, words.questions.caretaker.label, words.questions.caretaker.options.nobody);
    await user.click(screen.getByRole("button", { name: words.submit }));
    expect(screen.getByTestId("care-result")).toHaveAttribute("data-plan", "security");
    expect(screen.getByTestId("care-result-title")).toHaveTextContent(plans.security.name);
    expect(screen.getByTestId("care-reasons")).toHaveTextContent(words.reasons.security_plan);
    expect(screen.getByTestId("care-reasons")).toHaveTextContent(words.reasons.review_only);
    expect(screen.getByTestId("care-excluded")).toHaveTextContent(plans.security.excludes);
    // Nobody makes the updates, so the plan that includes them is named too.
    expect(screen.getByTestId("care-alternative")).toHaveTextContent(plans.website.name);
    expect(screen.getByRole("link", { name: words.contact })).toHaveAttribute("href", contact);
  });

  it("says that no public plan fits, with the closest one and without a price", async () => {
    const user = userEvent.setup();
    mount();
    await choose(user, t.questions.need.label, t.questions.need.options.ongoing);
    await choose(user, t.questions.system.label, t.questions.system.options.website);
    await user.click(screen.getByRole("checkbox", { name: t.beyond.options.round_the_clock }));
    await see(user);
    expect(screen.getByTestId("care-result")).toHaveAttribute("data-outcome", "none");
    expect(screen.getByTestId("care-reasons")).toHaveTextContent(t.reasons.beyond_round_the_clock);
    expect(screen.getByTestId("care-alternative")).toHaveTextContent("Website Care");
    expect(screen.queryByTestId("care-result-price")).not.toBeInTheDocument();
    expect(screen.queryByTestId("care-scope")).not.toBeInTheDocument();
  });

  it("an AI process gets its own service, a new feature gets a project", async () => {
    const user = userEvent.setup();
    mount();
    await choose(user, t.questions.need.label, t.questions.need.options.ongoing);
    await choose(user, t.questions.system.label, t.questions.system.options.ai);
    await see(user);
    expect(screen.getByTestId("care-result")).toHaveAttribute("data-outcome", "ai_managed");
    expect(screen.getByTestId("care-excluded")).toHaveTextContent(content.aiManaged.scope.excluded[3]);
    expect(screen.getByRole("link", { name: t.contact })).toHaveAttribute("href", "/bg/kontakti?usluga=ai_managed");
    expect(screen.queryByRole("link", { name: t.totalCost })).not.toBeInTheDocument(); // the calculator is off

    await choose(user, t.questions.need.label, t.questions.need.options.new_work);
    await see(user);
    expect(screen.getByTestId("care-result")).toHaveAttribute("data-outcome", "development");
    expect(screen.getByRole("link", { name: t.projects })).toHaveAttribute("href", "/bg/proektni-paketi");
  });
});
