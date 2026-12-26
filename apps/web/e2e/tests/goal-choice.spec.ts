import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

// The quick choice by goal on the homepage (components/home/GoalPicker.tsx). Off by default, the configurator is offered only
// where it is switched on, which is the commercial stack.
const configurator = process.env.E2E_COMMERCIAL_STACK === "1";
const GOALS = [
  { key: "new_site", bg: ["/bg/izrabotka-na-saytove", configurator ? "/bg/konfigurator" : "/bg/proektni-paketi"], en: ["/en/website-development", configurator ? "/en/configurator" : "/en/project-packages"] },
  { key: "more_orders", bg: ["/bg/uslugi/analizi-i-konversii", "/bg/uslugi/seo-optimizatsiya"], en: ["/en/services/analytics-and-conversion", "/en/services/seo-optimization"] },
  { key: "stop_manual_transfer", bg: ["/bg/instrumenti/roi-kalkulator", "/bg/uslugi/avtomatizatsiya-na-procesi"], en: ["/en/tools/roi-calculator", "/en/services/business-process-automation"] },
  { key: "connect_systems", bg: ["/bg/uslugi/api-integratsii-oblak-i-sigurnost", "/bg/instrumenti/integratsiya-na-danni"], en: ["/en/services/api-integrations-cloud-security", "/en/tools/data-integration"] },
  { key: "reliability", bg: ["/bg/uslugi/zashtita-i-uskoryavane-na-saytove", "/bg/instrumenti/nablyudaemost-i-nadezhdnost"], en: ["/en/services/website-security-and-performance", "/en/tools/observability-reliability"] },
  { key: "support", bg: ["/bg/paketi", "/bg/uslugi/poddrazhka-na-online-magazini"], en: ["/en/care-plans", "/en/services/ecommerce-maintenance"] },
] as const;

const choose = (page: Page, key: string) => page.getByTestId(`goal-${key}`).check({ force: true });
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

// The pages are made again at runtime, so a switched-on part is in the HTML and nothing moves under the pointer. Right after
// the start of a new image the first page may still be the one from the build.
test.beforeAll(async ({ request }) => {
  if (!configurator) return;
  test.setTimeout(120_000);
  for (const [path, entry] of [["/bg", "/bg/konfigurator"], ["/en", "/en/configurator"]]) {
    await expect.poll(async () => (await request.get(path)).text(), { timeout: 90_000, intervals: [1000, 5000] }).toContain(`href="${entry}"`);
  }
});

test("every goal reaches a service or a tool with one choice and one click, in both languages", async ({ page }) => {
  test.setTimeout(300_000); // every goal, its page and its service in both languages: 36 page loads, slow in WebKit
  for (const locale of ["bg", "en"] as const) {
    for (const goal of GOALS) {
      await page.goto(`/${locale}`);
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await choose(page, goal.key);
      await expect(page.getByTestId("goal-best")).toHaveAttribute("href", goal[locale][0]);
      await expect(page.getByTestId("goal-alternative")).toHaveAttribute("href", goal[locale][1]);
      await page.getByTestId("goal-best").click();
      await expect(page).toHaveURL(new RegExp(`${goal[locale][0]}$`));
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect((await page.request.get(goal[locale][1])).status(), goal[locale][1]).toBe(200);
    }
  }
});

test("the hero and its direct quote link stay, and the configurator is linked only while it is on", async ({ page }) => {
  await page.goto("/bg");
  await expect(page.getByTestId("hero-secondary")).toHaveAttribute("href", "/bg/kontakti?tip=oferta");
  await expect(page.getByTestId("hero-preview")).toBeVisible();
  await choose(page, "new_site");
  await expect(page.getByTestId("goal-answer")).toBeVisible();
  await expect(page.getByTestId("goal-picker").locator('a[href*="konfigurator"]')).toHaveCount(configurator ? 1 : 0);
});

test("Back returns to the homepage with the goal still chosen", async ({ page }) => {
  await page.goto("/bg");
  await choose(page, "support");
  await page.getByTestId("goal-best").click();
  await expect(page).toHaveURL(/\/bg\/paketi$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/bg$/);
  await expect(page.getByTestId("goal-support")).toBeChecked();
  await expect(page.getByTestId("goal-best")).toHaveAttribute("href", "/bg/paketi");
});

test("the choice works with the keyboard alone", async ({ page }) => {
  await page.goto("/en");
  await page.getByTestId("hero-primary").focus();
  // The number of stops before the goals may change with the hero; the goals must be among the next few.
  for (let step = 0; step < 8 && !(await page.getByTestId("goal-new_site").evaluate((el) => el === document.activeElement)); step++) await page.keyboard.press("Tab");
  await expect(page.getByTestId("goal-new_site")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByTestId("goal-more_orders")).toBeChecked();
  await page.keyboard.press("Tab");
  await expect(page.getByTestId("goal-best")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/en\/services\/analytics-and-conversion$/);
});

for (const width of [320, 390, 768, 1024, 1440]) {
  test(`fits at ${width}px with reduced motion, before and after a choice`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
    const page = await context.newPage();
    for (const path of ["/bg", "/en"]) {
      await page.goto(path);
      expect(await overflow(page), `${path} before`).toBeLessThanOrEqual(0);
      await choose(page, "stop_manual_transfer");
      await expect(page.getByTestId("goal-answer")).toBeVisible();
      expect(await overflow(page), `${path} after`).toBeLessThanOrEqual(0);
      const box = (await page.getByTestId("goal-picker").boundingBox())!;
      expect(box.x >= 0 && box.x + box.width <= width).toBe(true);
    }
    const results = await new AxeBuilder({ page }).include('[data-testid="goal-picker"]').withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(results.violations.map((v) => v.id)).toEqual([]);
    await context.close();
  });
}
