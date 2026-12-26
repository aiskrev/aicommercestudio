import { expect, test } from "@playwright/test";

/**
 * Every optional part of the website, switched on one at a time (docs/roadmap/aics-20, scenario R10): exactly the parts
 * named in E2E_SWITCHES exist, and the public path (home, a service, the ROI calculator in the browser, an ordinary
 * enquiry) works with any set of them. Runs where the set is known: E2E_SWITCHES="" is the default configuration.
 *   E2E_SWITCHES="brief,demos" npx playwright test tests/switches.spec.ts
 */
const given = process.env.E2E_SWITCHES;
const on = new Set((given ?? "").split(",").filter(Boolean));
test.skip(given === undefined, "needs E2E_SWITCHES, the list of the parts that are switched on");

/** Pages of a part answer 404 while it is off; parts inside another page are looked for by their test id. */
const PAGES: Record<string, string[]> = {
  brief: ["/bg/proektno-rezyume", "/en/project-summary"],
  demos: ["/bg/demo-tsentar/protsesi"],
  projects: ["/bg/proekti", "/en/case-studies"],
  configurator: ["/bg/konfigurator", "/en/configurator"],
  basket: ["/bg/zayavka", "/en/quote-request"],
  quotations: ["/bg/oferta", "/en/quotation"],
};
const PARTS: Record<string, [page: string, testId: string]> = {
  cost: ["/bg/tseni", "total-cost"],
  care: ["/bg/paketi", "care-guide"],
  demos: ["/bg/demo-tsentar", "demo-section-flows"],
};

test("exactly the switched-on parts exist", async ({ page, request }) => {
  test.setTimeout(150_000);
  for (const [part, paths] of Object.entries(PAGES)) {
    for (const path of paths) {
      const expected = on.has(part) ? 200 : 404;
      await expect.poll(async () => (await request.get(path)).status(), { message: `${path} (${part})`, timeout: 90_000, intervals: [500, 3000] }).toBe(expected);
    }
  }
  for (const [part, [path, testId]] of Object.entries(PARTS)) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    if (on.has(part)) await expect(page.getByTestId(testId), part).toBeVisible({ timeout: 15_000 });
    else {
      await page.waitForLoadState("networkidle");
      await expect(page.getByTestId(testId), part).toHaveCount(0);
    }
  }
});

test("no link of the main pages leads to a part that is off", async ({ page, request }) => {
  test.setTimeout(150_000);
  const seen = new Map<string, string>();
  for (const path of ["/bg", "/bg/tseni", "/bg/paketi", "/bg/proektni-paketi", "/bg/demo-tsentar", "/bg/kontakti", "/bg/instrumenti/roi-kalkulator"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    for (const href of await page.locator('a[href^="/"]').evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).getAttribute("href")!.split("#")[0]))) if (!seen.has(href)) seen.set(href, path);
  }
  const broken: string[] = [];
  for (const [href, from] of seen) if ((await request.get(href)).status() >= 400) broken.push(`${href} (from ${from})`);
  expect(broken).toEqual([]);
});

test("the service, the calculation and an ordinary enquiry work, also when the answer is slow", async ({ page }) => {
  await page.goto("/bg");
  await page.getByTestId("goal-reliability").check({ force: true });
  await page.getByTestId("goal-best").click();
  await expect(page).toHaveURL(/\/bg\/uslugi\/zashtita-i-uskoryavane-na-saytove$/);

  await page.goto("/bg/instrumenti/roi-kalkulator");
  for (const [label, value] of [
    ["Задачи на месец", "2000"], ["Средно време за задача", "12"], ["Пълна цена на час труд", "25"], ["Дял на автоматизираните задачи", "60"],
    ["Намаление на времето за автоматизирана задача", "70"], ["Време за човешки преглед", "2"], ["Дял на изключенията и преработката", "0"],
    ["Еднократни разходи за внедряване", "15000"], ["Месечни разходи за AI, API и инфраструктура", "300"], ["Месечни разходи за поддръжка", "200"],
  ]) await page.getByLabel(label).fill(value);
  await page.getByRole("radio", { name: "12 месеца" }).check();
  await page.getByRole("radio", { name: "50%" }).check();
  await expect(page.getByTestId("roi-net-monthly")).toContainText(/1\s?100\s€/);

  const sent: string[] = [];
  await page.route("**/api/public/leads", async (route) => {
    sent.push(route.request().method());
    await new Promise((resolve) => setTimeout(resolve, 5000));
    await route.continue();
  });
  await page.goto("/bg/kontakti");
  await page.locator("#contact-service").selectOption("automation");
  await page.locator("#contact-name").fill("Тест Модули");
  await page.locator("#contact-company").fill("Тестова фирма");
  await page.locator("#contact-email").fill(`switches-${Date.now()}@example.com`);
  await page.locator("#contact-message").fill("Синтетично запитване при избрана конфигурация на модулите.");
  await page.locator("#contact-privacy_acknowledged").check();
  await page.locator("form button[type=submit]").dblclick();
  await expect(page.getByTestId("contact-success")).toBeVisible({ timeout: 20_000 });
  expect(sent).toHaveLength(1);
});
