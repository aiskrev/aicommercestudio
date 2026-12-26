import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

// Total cost of a project with its support (/bg/tseni#total-cost), the care guide (/bg/paketi#care-guide) and the
// explanation of a configuration. Off by default: the first block runs on the default stack; the rest needs the
// commercial test stack (scripts/test-commercial-e2e.ps1).
const commercial = process.env.E2E_COMMERCIAL_STACK === "1";
const basketOn = process.env.E2E_QUOTE_BASKET !== "0";
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

const number = async (page: Page, attribute: string) => Number(await page.getByTestId("total-cost-result").getAttribute(attribute));

async function fits(page: Page, label: string) {
  const sizes = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(sizes.scroll, label).toBeLessThanOrEqual(sizes.client);
}

async function axe(page: Page, include: string, label: string) {
  const results = await new AxeBuilder({ page }).include(include).withTags(TAGS).analyze();
  expect(results.violations.map((violation) => violation.id), label).toEqual([]);
}

test.describe("switched off (the default)", () => {
  test.skip(commercial, "the default stack only");

  test("neither section exists and the pages are as before", async ({ page, request }) => {
    const flags = await (await request.get("/api/site-flags")).json();
    expect(flags).toMatchObject({ totalCost: false, careGuide: false });
    for (const [path, section] of [
      ["/bg/tseni", "total-cost"],
      ["/en/pricing", "total-cost"],
      ["/bg/paketi", "care-guide"],
    ] as const) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      await expect(page.getByTestId(section)).toHaveCount(0);
      await expect(page.locator(`a[href$="#${section}"]`)).toHaveCount(0);
    }
  });
});

test.describe("switched on", () => {
  test.skip(!commercial, "the commercial test stack only");

  test("from the care guide to the total: the plan comes along, the period changes, the support is removed", async ({ page }) => {
    await page.goto("/bg/paketi");
    await page.getByRole("link", { name: "Помощ при избора" }).click();
    const guide = page.getByTestId("care-guide");
    await guide.getByRole("group", { name: "Какво ви трябва?" }).getByRole("radio", { name: /Постоянна грижа/ }).check();
    await guide.getByRole("group", { name: "За какво е поддръжката?" }).getByRole("radio", { name: "Онлайн магазин" }).check();
    await guide.getByRole("group", { name: "На каква платформа е магазинът?" }).getByRole("radio", { name: "Shopify или WooCommerce" }).check();
    await guide.getByRole("group", { name: "Свързана ли е с други системи?" }).getByRole("radio", { name: /ERP/ }).check();
    await guide.getByRole("button", { name: "Вижте резултата" }).click();
    await expect(page.getByTestId("care-result")).toHaveAttribute("data-plan", "commerce");
    await expect(page.getByTestId("care-alternative")).toContainText("Automation Care");
    await expect(page.getByTestId("care-clarify")).toContainText("Договаря се в индивидуалния договор");
    expect(await page.getByTestId("care-result").innerText()).not.toMatch(/24\/7/);
    await axe(page, '[data-testid="care-guide"]', "care guide with a result");

    await page.getByRole("link", { name: "Вижте общата сметка с поддръжката" }).click();
    await expect(page).toHaveURL(/\/bg\/tseni#total-cost$/);
    await expect(page.getByRole("checkbox", { name: /Commerce Care/ })).toBeChecked();
    await page.getByLabel("Какъв проект?").selectOption("store_complete");
    const year = await number(page, "data-known");
    await expect(page.getByTestId("total-cost-title")).toHaveText("Известна част за 12 месеца");
    await expect(page.getByTestId("total-cost-missing")).toContainText("Домейн");
    await page.getByRole("radio", { name: "24 месеца" }).check();
    expect(await number(page, "data-known")).toBeGreaterThan(year);
    await page.getByRole("button", { name: "Премахнете поддръжката" }).click();
    expect(await number(page, "data-known")).toBeLessThan(year);
    await axe(page, '[data-testid="total-cost"]', "total cost");
    expect(new URL(page.url()).search).toBe("");
  });

  test("no public plan fits: said plainly, without a price", async ({ page }) => {
    await page.goto("/en/care-plans#care-guide");
    const guide = page.getByTestId("care-guide");
    await guide.getByRole("radio", { name: "Ongoing care for a working system" }).check();
    await guide.getByRole("radio", { name: "A website", exact: true }).check();
    await guide.getByRole("checkbox", { name: "Someone on duty at night and at weekends" }).check();
    await guide.getByRole("button", { name: "See the result" }).click();
    await expect(page.getByTestId("care-result-title")).toHaveText("No public plan fits");
    await expect(page.getByTestId("care-result-title")).toBeFocused();
    await expect(page.getByTestId("care-result")).not.toContainText("€");
  });

  test("a store with an ERP: explained, one condition changed, no old sum left", async ({ page }) => {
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
    await page.getByRole("checkbox", { name: "Поддръжка", exact: true }).check();
    await next();
    await page.getByRole("radio", { name: "Гъвкаво" }).check();
    await page.getByRole("radio", { name: "Предпочитам да обсъдим" }).check();
    await next();

    const result = page.getByTestId("review-result");
    await expect(result).toHaveAttribute("data-package", "store_complete");
    for (const title of ["Защо този вариант?", "Какво променя цената?", "Какво още трябва да уточним?"]) await expect(result.getByRole("heading", { name: title })).toBeVisible();
    await expect(page.getByTestId("scope-comparison").locator("[data-scope]")).toHaveCount(3);
    await expect(page.getByTestId("total-cost-title")).toHaveText("Известна част за 12 месеца");
    const before = await number(page, "data-known");

    const change = page.getByTestId("change-condition");
    await change.locator("summary").click();
    await change.getByRole("checkbox", { name: /ERP/ }).uncheck();
    await expect(page.getByTestId("review-before")).toBeVisible();
    await expect(result).toHaveAttribute("data-package", "store_setup"); // without the ERP the starter store fits
    expect(await number(page, "data-known")).toBeLessThan(before);
    await expect(change.getByRole("checkbox", { name: "Поддръжка", exact: true })).toBeChecked();
    await expect(page.getByTestId(basketOn ? "configurator-basket" : "configurator-quote-form")).toBeVisible();
    await axe(page, '[data-testid="project-configurator"]', "review with the change panel open");
  });

  test("the configurator switched off between two steps leads to the public pages and keeps the answers", async ({ page }) => {
    await page.route("**/api/public/configurator/review", (route) => route.fulfill({ status: 404, json: { code: "not_found" } }));
    await page.addInitScript(() => {
      const answers = { project_type: "business_website", pages: "up_to_5", products: "none", languages: "one", build: "new", content_migration: false, store_migration: false, features: [], branding: "existing", design_level: "standard", accessibility: false, interactive_elements: false, operations: [], timeline: "flexible", budget_range: "undisclosed" };
      window.sessionStorage.setItem("acs.configurator.2026-11.1", JSON.stringify(answers));
    });
    await page.goto("/bg/konfigurator#review");
    await expect(page.getByTestId("review-error")).toContainText("не е достъпен");
    await expect(page.getByTestId("configurator-other-ways").getByRole("link")).toHaveCount(3);
    expect(await page.evaluate(() => window.sessionStorage.getItem("acs.configurator.2026-11.1"))).toContain("business_website");
  });

  for (const width of [320, 768, 1440]) {
    test(`both sections fit at ${width}px`, async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
      const page = await context.newPage();
      await page.goto("/bg/tseni#total-cost");
      await page.getByLabel("Какъв проект?").selectOption("store_complete");
      await page.getByRole("checkbox", { name: /Commerce Care/ }).check();
      await fits(page, `total cost @${width}`);
      await page.goto("/bg/paketi#care-guide");
      const guide = page.getByTestId("care-guide");
      await guide.getByRole("radio", { name: /Постоянна грижа/ }).check();
      await guide.getByRole("radio", { name: /AI агент/ }).check();
      await guide.getByRole("button", { name: "Вижте резултата" }).click();
      await expect(page.getByTestId("care-result")).toBeVisible();
      await fits(page, `care guide @${width}`);
      await context.close();
    });
  }
});
