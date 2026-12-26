import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

// The demonstrations with branches (DEMO_FLOWS_ENABLED). On the default stack they are off and must not exist;
// scripts/test-commercial-e2e.ps1 runs this file with the switch on.
const on = process.env.E2E_COMMERCIAL_STACK === "1";
const BG = "/bg/demo-tsentar/protsesi";
const EN = "/en/demo-centre/processes";
const FLOWS = ["quote_request", "order_stock", "document_intake"];

const choose = (page: Page, key: string) => page.getByTestId(`choose-${key}`).check({ force: true });
const step = (page: Page, key: string) => page.locator(`[data-step="${key}"]`);
const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
async function openAll(page: Page) {
  while (!(await page.getByTestId("flow-decision").isVisible())) await page.getByTestId("flow-next").click();
}
/** Answers at a decision and waits until the page has taken the answer: the old decision must not count as the next one. */
async function answer(page: Page, testId: string) {
  const before = await page.getByTestId("flow-decision").getAttribute("data-state");
  await page.getByTestId(testId).click();
  await expect(page.locator(`[data-testid="flow-decision"][data-state="${before}"]`)).toHaveCount(0);
}

test.describe("switched off", () => {
  test.skip(on, "The commercial stack has the demonstrations on.");

  test("the page, the section, the sitemap entry and the API route do not exist", async ({ page, request }) => {
    for (const path of [BG, EN]) expect((await request.get(path)).status(), path).toBe(404);
    await page.goto("/bg/demo-tsentar");
    await expect(page.getByTestId("demo-section-interactive")).toBeVisible();
    await expect(page.getByTestId("demo-section-flows")).toHaveCount(0);
    expect(await (await request.get("/sitemap.xml")).text()).not.toContain("demo-tsentar/protsesi");
    expect((await request.post("/api/public/demos/flows/quote_request/run", { data: { case: "normal", decisions: [] } })).status()).toBe(404);
  });
});

test.describe("switched on", () => {
  test.skip(!on, "Needs the commercial stack (scripts/test-commercial-e2e.ps1).");
  test.use({ reducedMotion: "reduce" });

  test("the demo centre leads to each process", async ({ page }) => {
    await page.goto("/en/demo-centre");
    const section = page.getByTestId("demo-section-flows");
    await expect(section.getByRole("link")).toHaveCount(3);
    await section.getByRole("link").nth(1).click();
    await expect(page).toHaveURL(new RegExp(`${EN}#order_stock$`));
    await expect(page.getByTestId("choose-order_stock")).toBeChecked();
    await expect(page.getByTestId("flow-empty")).toBeVisible();
  });

  test("every process: missing data, approval, and nothing executed", async ({ page }) => {
    await page.goto(BG);
    for (const flow of FLOWS) {
      await choose(page, flow);
      await choose(page, "missing");
      await page.getByTestId("flow-start").click();
      await openAll(page);
      await expect(step(page, "rules")).toHaveAttribute("data-status", "flagged");
      await answer(page, "flow-provide");
      await openAll(page);
      await expect(page.locator('[data-row="draft"]')).toHaveAttribute("data-changed", "true");
      await answer(page, "flow-approve");
      await openAll(page);
      await expect(step(page, "action")).toHaveAttribute("data-status", "simulated");
    }
  });

  test("a refusal stops the action, a new attempt is possible, and a reload begins nothing", async ({ page }) => {
    const calls: string[] = [];
    page.on("request", (request) => request.url().includes("/api/public/demos/") && calls.push(request.method()));
    await page.goto(BG);
    await choose(page, "person");
    await page.getByTestId("flow-start").click();
    await openAll(page);
    await answer(page, "flow-refuse");
    await openAll(page);
    await expect(step(page, "action")).toHaveAttribute("data-status", "stopped");
    await expect(page.getByTestId("flow-decision").getByRole("button")).toHaveCount(1);
    await page.getByTestId("flow-retry").click();
    await expect(page.getByTestId("flow-attempt")).toContainText("2");
    const before = calls.length;
    await page.reload();
    await expect(page.getByTestId("flow-empty")).toBeVisible();
    await page.waitForTimeout(1500);
    expect(calls.length).toBe(before);
  });

  test("the whole path works with the keyboard", async ({ page }) => {
    await page.goto(EN);
    await page.getByTestId("choose-quote_request").focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("ArrowDown");
    await expect(page.getByTestId("choose-missing")).toBeChecked();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    for (let i = 0; i < 2; i++) {
      await page.getByTestId("flow-next").focus();
      await page.keyboard.press("Enter");
    }
    // The step buttons are gone: the focus is at the decision, so the next Tab is the first answer.
    await expect(page.getByTestId("flow-decision")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByTestId("flow-provide")).toBeFocused();
  });

  test("only the process and the need reach the enquiry", async ({ page }) => {
    await page.goto(BG);
    await page.getByTestId("flow-start").click();
    await expect(page.getByTestId("flow-mine")).toBeVisible();
    await choose(page, "approval");
    await page.getByTestId("flow-mine").getByTestId("add-to-brief").getByRole("button").click();
    await expect(page.getByTestId("flow-mine").getByRole("link", { name: /резюме|прегле/i })).toBeVisible();
    const stored = await page.evaluate(() => JSON.stringify({ ...sessionStorage, ...localStorage }));
    expect(stored).toContain("quote_request");
    expect(stored).toContain("approval");
    for (const invented of ["120", "quote_request_draft_1", "normal"]) expect(stored).not.toContain(invented);
    expect(page.url()).not.toContain("approval");
  });

  for (const width of [320, 768, 1440]) {
    test(`fits at ${width}px and has no serious accessibility problem`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      for (const path of [BG, EN]) {
        await page.goto(path);
        await choose(page, "person");
        await page.getByTestId("flow-start").click();
        await openAll(page);
        expect(await overflow(page), path).toBeLessThanOrEqual(0);
      }
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      expect(results.violations.map((v) => v.id)).toEqual([]);
    });
  }
});
