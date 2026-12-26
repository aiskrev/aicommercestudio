import { expect, type Page, test } from "@playwright/test";

/**
 * Pages with the parts of roadmap AICS-20 at the outer sizes: 1920 px, text at twice the size, a phone with a notch, and
 * with the privacy notice open (it lies over the page and must not cover the only way on). E2E_BROWSERS=firefox,webkit runs
 * these checks and the two main paths in the other engines as well (playwright.config.ts).
 */
const commercial = process.env.E2E_COMMERCIAL_STACK === "1";
const PAGES = [
  "/bg", "/en", "/bg/tseni", "/bg/paketi", "/bg/kontakti", "/bg/instrumenti/roi-kalkulator", "/bg/demo-tsentar",
  ...(commercial ? ["/bg/proektno-rezyume", "/bg/demo-tsentar/protsesi", "/bg/proekti", "/bg/konfigurator"] : []),
];
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

async function check(page: Page) {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(`${page.url()}: ${error.message}`));
  for (const path of PAGES) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await overflow(page), path).toBeLessThanOrEqual(0);
  }
  expect(errors).toEqual([]);
}

test.describe("1920 px", () => {
  test.use({ viewport: { width: 1920, height: 1080 } });
  test("the pages use the width and do not scroll sideways", async ({ page }) => check(page));
});

test.describe("200% zoom", () => {
  // A 1280 px window at 200% gives the page 640 px and twice the pixels, which is what the browser's own zoom does.
  test.use({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 2 });
  test("nothing is cut off and nothing scrolls sideways", async ({ page }) => check(page));
});

test("the browser keeps the page out of the notch and the rounded corners", async ({ page }) => {
  // Without "viewport-fit=cover" phones lay the page out inside the safe area themselves; the site relies on that.
  await page.goto("/bg");
  await expect(page.locator("meta[name=viewport]")).toHaveAttribute("content", /^(?!.*viewport-fit=cover)(?!.*user-scalable=no)(?!.*maximum-scale=1\b).*width=device-width/);
});

test.describe("privacy notice open", () => {
  test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 390, height: 844 } });
  test("the notice does not take the choice, the calculator or the form away", async ({ page }) => {
    await page.goto("/bg");
    const notice = page.getByTestId("cookie-notice");
    await expect(notice).toBeVisible();
    await page.getByTestId("goal-support").check({ force: true });
    await page.getByTestId("goal-best").click();
    await expect(page).toHaveURL(/\/bg\/paketi$/);
    await expect(notice).toBeVisible();
    await page.goto("/bg/kontakti");
    await page.locator("#contact-name").fill("Тест Известие");
    const send = page.locator("form button[type=submit]");
    await send.scrollIntoViewIfNeeded();
    await send.click({ trial: true });
  });
});

test.describe("slow scripts", () => {
  // The scripts of the page come three seconds late, as on a weak connection.
  const late = (page: Page) => page.route(/_next\/static\/.*\.js/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 3000));
    await route.continue().catch(() => undefined); // the page may be gone by then
  });

  test("the contact form keeps what was typed before it came to life", async ({ page }) => {
    await late(page);
    await page.goto("/bg/kontakti?usluga=automation", { waitUntil: "commit" });
    await page.locator("#contact-name").fill("Тест Бавен");
    await page.locator("#contact-message").fill("Написано преди страницата да оживее.");
    await expect(page.locator("form[data-waiting]")).toHaveCount(0, { timeout: 30_000 });
    await expect(page.locator("#contact-service")).toHaveValue("automation");
    await expect(page.locator("#contact-name")).toHaveValue("Тест Бавен");
    await expect(page.locator("#contact-message")).toHaveValue("Написано преди страницата да оживее.");
  });

  test("Enter before that puts nothing in the address", async ({ page }) => {
    await late(page);
    const opened: string[] = [];
    page.on("request", (request) => request.isNavigationRequest() && opened.push(request.url()));
    await page.goto("/bg/kontakti", { waitUntil: "commit" });
    await page.locator("#contact-email").fill("slow@example.com");
    await page.locator("#contact-email").press("Enter");
    await expect.poll(() => opened.length).toBe(2);
    expect(opened.join(" ")).not.toContain("slow");
    expect(page.url()).not.toContain("?");
  });
});
