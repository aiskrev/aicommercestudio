import { type APIRequestContext, expect, type Page, test } from "@playwright/test";

/**
 * Whole paths across several modules (docs/roadmap/aics-20, scenarios R01, R02 and R04), from the first page to what the
 * staff read in the CRM. Invented data only. Each module has its own specs; these prove that they work together.
 * Needs the commercial test stack (scripts/test-commercial-e2e.ps1).
 */
test.skip(process.env.E2E_COMMERCIAL_STACK !== "1", "needs the commercial test stack (scripts/test-commercial-e2e.ps1)");
test.describe.configure({ timeout: 150_000 }); // each scenario is a whole visit over five to ten pages

const email = process.env.ADMIN_BOOTSTRAP_EMAIL ?? "";
const password = process.env.ADMIN_BOOTSTRAP_PASSWORD ?? "";
type Fact = { key: string; origin: string; value: unknown };
type Lead = { id: string; company: string | null; quote_basket: Record<string, unknown> | null; project_brief: { items: { tool: string; facts: Fact[] }[] } | null };

async function onlyLead(request: APIRequestContext, address: string): Promise<Lead> {
  expect((await request.post("/api/admin/auth/login", { data: { email, password } })).status(), "staff sign-in").toBe(200);
  const list = await (await request.get(`/api/admin/leads?q=${encodeURIComponent(address)}`)).json();
  expect(list.items).toHaveLength(1);
  return (await request.get(`/api/admin/leads/${list.items[0].id}`)).json();
}

async function fillContact(page: Page, address: string, message: string) {
  const service = page.locator("#contact-service");
  if (!(await service.inputValue())) await service.selectOption("automation");
  await page.locator("#contact-name").fill("Тест Приемане");
  await page.locator("#contact-email").fill(address);
  await page.locator("#contact-message").fill(message);
  await page.locator("#contact-privacy_acknowledged").check();
}

/** Everything that left the browser: addresses, referrers and bodies. */
function recordRequests(page: Page) {
  const sent: string[] = [];
  page.on("request", (request) => sent.push([request.method(), request.url(), request.headers().referer ?? "", request.postData() ?? ""].join(" ")));
  return sent;
}

test.describe("R01: a shop owner on a phone, in Bulgarian", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("problem, tool in two taps, demonstration, summary, enquiry; the CRM holds only what was approved", async ({ page, request }) => {
    const address = `r01-${Date.now()}@example.com`;
    await page.goto("/bg");
    await page.waitForLoadState("networkidle");
    // The card, not the hidden input: a forced tap does not wait for the page to stop scrolling and can land on a neighbour.
    await page.getByTestId("goal-stop_manual_transfer").locator("xpath=..").tap();
    await expect(page.getByTestId("goal-stop_manual_transfer")).toBeChecked();
    await page.getByTestId("goal-best").tap();
    await expect(page).toHaveURL(/\/bg\/instrumenti\/roi-kalkulator$/);

    // From the calculator back to the homepage and on to the demonstrations, by the links of the page.
    await page.goBack();
    await expect(page).toHaveURL(/\/bg$/);
    await page.getByRole("main").locator(`a[href="/bg/demo-tsentar"]`).last().click();
    await expect(page).toHaveURL(/\/bg\/demo-tsentar$/);
    await page.locator(`a[href="/bg/demo-tsentar/protsesi#order_stock"]`).click();
    await expect(page).toHaveURL(/protsesi#order_stock$/);
    await expect(page.getByTestId("choose-order_stock")).toBeChecked();
    await expect(page.locator("#order_stock")).toBeInViewport();
    await page.getByTestId("flow-start").click();
    const mine = page.getByTestId("flow-mine");
    await page.getByTestId("choose-approval").check();
    await expect(page.getByTestId("choose-approval")).toBeChecked();
    await mine.getByTestId("add-to-brief").getByRole("button").click();
    await mine.getByTestId("add-to-brief").getByRole("link").click();

    await expect(page).toHaveURL(/\/bg\/proektno-rezyume$/);
    await expect(page.getByTestId("brief-item-demo")).toBeVisible();
    await page.getByRole("link", { name: "Приложи към запитване" }).click();
    await expect(page.getByTestId("contact-brief")).toHaveAttribute("data-attached", "true");
    await fillContact(page, address, "Поръчките се въвеждат два пъти: в магазина и в складовата програма.");
    await page.locator("form button[type=submit]").click();
    await expect(page.getByTestId("contact-success")).toBeVisible();

    const lead = await onlyLead(request, address);
    expect(lead.company).toBeNull();
    expect(lead.project_brief!.items).toHaveLength(1);
    const [item] = lead.project_brief!.items;
    expect(item.tool).toBe("demo");
    // The invented records of the demonstration are not a client's orders and never reach the enquiry.
    expect(item.facts.map((fact) => [fact.key, fact.value]).sort()).toEqual([["need", "approval"], ["scenario", "order_stock"]]);
  });
});

test("R02: Finder, team and ROI in English; a second option, another period and no amount leaves the browser", async ({ page, request }) => {
  const address = `r02-${Date.now()}@example.com`;
  const sent = recordRequests(page);
  await page.goto("/en/tools/automation-finder");
  const form = page.getByTestId("finder-form");
  await form.getByLabel("Process 1", { exact: true }).fill("Supplier payments of Orion Ltd");
  await form.getByLabel("Department").first().selectOption("finance");
  await form.getByRole("button", { name: "Next" }).click();
  const groups = await form.getByRole("group").all();
  for (const [index, level] of [4, 4, 3, 2, 2, 1, 2, 3, 2, 2].entries()) await groups[index].getByRole("radio").nth(level).check();
  await form.getByRole("button", { name: "See the result" }).click();
  await page.getByTestId("finder-result").getByTestId("add-to-brief").getByRole("button").first().click();

  // The finder leads to the team tool; a saved configuration stands for filling its steps in.
  await page.getByTestId("finder-result").getByRole("link", { name: /team/i }).first().click();
  await expect(page).toHaveURL(/\/en\/tools\/ai-team/);
  const team = { c: ["ecommerce", "s51_250", "support", "slow_response", "v1k_10k"], d: ["support"], a: ["customer_support"], g: {}, p: ["managed_cloud", "shared"] };
  await page.goto(`/en/tools/ai-team?t=${Buffer.from(JSON.stringify(team)).toString("base64url")}`);
  await page.getByTestId("add-to-brief").getByRole("button").first().click();
  await page.getByTestId("team-roi-link").click();

  // The costs came from the team; the visitor sees where from, changes one and adds their own figures.
  await expect(page.getByText("Costs were filled in from the AI team configurator")).toBeVisible();
  const cost = page.getByLabel("One-time implementation cost").first();
  await expect(cost).not.toHaveValue("");
  await cost.fill("48213");
  for (const [label, value] of [
    ["Tasks per month", "2173"],
    ["Average time per task", "13"],
    ["Fully loaded hourly labour cost", "37.45"],
    ["Share of tasks automated", "61"],
    ["Time reduction per automated task", "71"],
    ["Human review time", "1"],
    ["Exception and rework rate", "4"],
  ]) await page.getByLabel(label).first().fill(value);
  await page.getByRole("radio", { name: /^100% / }).check();
  await page.getByRole("radio", { name: "12 months" }).check();
  const breakEven = page.getByTestId("roi-break-even-volume");
  const inOneYear = await breakEven.innerText();
  await page.getByRole("radio", { name: "24 months" }).check();
  await expect(breakEven).not.toHaveText(inOneYear);

  const comparison = page.getByTestId("roi-comparison");
  await comparison.getByRole("button", { name: "Add a second option" }).click();
  await comparison.getByRole("button", { name: /Copy the values/ }).click();
  await comparison.getByTestId("add-to-brief").getByRole("button").click();
  await comparison.getByTestId("add-to-brief").getByRole("link").click();

  await expect(page).toHaveURL(/\/en\/project-summary$/);
  for (const tool of ["finder", "team", "roi_comparison"]) await expect(page.getByTestId(`brief-item-${tool}`)).toBeVisible();
  await page.getByRole("button", { name: "Leave the amounts out" }).click();
  await page.getByRole("link", { name: "Attach to an enquiry" }).click();
  await fillContact(page, address, "Please compare both options with us.");
  await page.locator("form button[type=submit]").click();
  await expect(page.getByTestId("contact-success")).toBeVisible();
  await page.waitForTimeout(4500); // the statistics are sent a few seconds later

  const enquiry = sent.filter((entry) => entry.includes("/api/public/leads"));
  expect(enquiry).toHaveLength(1);
  for (const secret of ["48213", "37.45", "Orion", "hourly_cost", "implementation_cost"]) {
    expect(sent.filter((entry) => entry.includes(secret)), secret).toEqual([]);
  }
  // The volume is no amount of money: it stays in the summary the visitor attached, and goes nowhere else.
  expect(enquiry[0]).toContain("2173");
  expect(sent.filter((entry) => entry.includes("2173"))).toEqual(enquiry);
  const lead = await onlyLead(request, address);
  expect(lead.project_brief!.items.map((item) => item.tool).sort()).toEqual(["finder", "roi_comparison", "team"]);
});

test("R04: store, ERP and support; the part without a price stays unknown everywhere, and no old sum is left", async ({ page, request }) => {
  test.skip(process.env.E2E_QUOTE_BASKET === "0", "the request goes through the quote basket");
  const address = `r04-${Date.now()}@example.com`;
  const known = () => page.getByTestId("total-cost-result").getAttribute("data-known");
  await page.goto("/bg/konfigurator");
  await expect(page.getByTestId("project-configurator")).toHaveAttribute("data-ready", "true");
  const next = () => page.getByRole("button", { name: /^(Напред|Към прегледа)$/ }).click();
  await page.getByRole("radio", { name: /Онлайн магазин/ }).check();
  await next();
  for (const name of ["До 5", "До 50", "Един", "Нов проект"]) await page.getByRole("radio", { name, exact: true }).check();
  await next();
  await page.getByTestId("q-features").getByRole("checkbox", { name: /ERP/ }).check();
  await next();
  await page.getByRole("radio", { name: /Да, имаме лого/ }).check();
  await page.getByRole("radio", { name: "Стандартна дизайн система" }).check();
  await next();
  // Upkeep has a published monthly price; help for the team has none and must stay unknown to the end.
  for (const name of ["Поддръжка", "Помощ за екипа"]) await page.getByRole("checkbox", { name, exact: true }).check();
  await next();
  await page.getByRole("radio", { name: "Гъвкаво" }).check();
  await page.getByRole("radio", { name: "Предпочитам да обсъдим" }).check();
  await next();

  const result = page.getByTestId("review-result");
  await expect(result).toHaveAttribute("data-package", "store_complete");
  await expect(page.getByTestId("total-cost-title")).toHaveText("Известна част за 12 месеца");
  const withErp = await known();

  // Another language: the same answers, the same known part, still "known part" and not a total.
  await page.getByTestId("lang-en").first().click();
  await expect(page).toHaveURL(/\/en\/configurator#/);
  await expect(page.getByTestId("project-configurator")).toHaveAttribute("data-ready", "true");
  await expect(page.getByTestId("review-result")).toHaveAttribute("data-package", "store_complete");
  await expect(page.getByTestId("total-cost-title")).toContainText("Known part");
  expect(await known()).toBe(withErp);

  const change = page.getByTestId("change-condition");
  await change.locator("summary").click();
  await change.getByRole("checkbox", { name: /ERP/ }).uncheck();
  await expect(page.getByTestId("review-result")).toHaveAttribute("data-package", "store_setup");
  expect(Number(await known())).toBeLessThan(Number(withErp));
  await change.getByRole("checkbox", { name: /ERP/ }).check();
  await expect(page.getByTestId("review-result")).toHaveAttribute("data-package", "store_complete");
  expect(await known()).toBe(withErp);

  // The request and the CRM name the part without a price and say that the ERP connection is assessed.
  await page.getByTestId("configurator-basket").getByRole("button").first().click();
  await expect(page).toHaveURL(/\/en\/quote-request$/);
  await expect(page.getByTestId("basket-unpriced")).toContainText("Help for the team");
  await expect(page.getByTestId("quote-basket")).toContainText("Each integration is assessed by the API available.");
  const form = page.getByTestId("basket-quote-form");
  await form.locator('input[autocomplete="name"]').fill("Acceptance Test");
  await form.locator('input[autocomplete="organization"]').fill("R04 Company");
  await form.locator('input[type="email"]').fill(address);
  await form.getByRole("checkbox").first().check();
  await form.locator("button[type=submit]").click();
  await expect(page.getByTestId("basket-quote-form-sent")).toBeVisible();

  const lead = await onlyLead(request, address);
  expect(lead.company).toBe("R04 Company");
  expect(JSON.stringify(lead.quote_basket)).toContain("erp");
  await page.goto("/admin");
  await page.request.post("/api/admin/auth/login", { data: { email, password } });
  await page.goto(`/admin/leads/${lead.id}`);
  // The admin area opens in the language the browser used last, here English.
  for (const text of ["ERP connection", "Needs an assessment before a quote: Help for the team."]) await expect(page.getByRole("main")).toContainText(text);
});
