import AxeBuilder from "@axe-core/playwright";
import { type Browser, type BrowserContext, expect, type Page, test } from "@playwright/test";

import { asStaff } from "./support/staff";

// The day screen and the recorded replies (docs/ADMIN_CRM.md). Off by default: the first block runs on the default
// stack; the rest needs the commercial test stack (scripts/test-commercial-e2e.ps1).
const commercial = process.env.E2E_COMMERCIAL_STACK === "1";
const email = process.env.ADMIN_BOOTSTRAP_EMAIL ?? "";
const password = process.env.ADMIN_BOOTSTRAP_PASSWORD ?? "";
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

async function login(page: Page) {
  await page.goto("/admin/login");
  await page.getByLabel("Имейл").fill(email);
  await page.getByLabel("Парола").fill(password);
  await page.getByRole("button", { name: "Вход" }).click();
  await page.waitForURL(/\/admin$/);
}

test.describe("switched off (the default)", () => {
  test.skip(commercial || !email || !password, "the default stack with the bootstrap administrator only");

  test("the menu has no day screen, and its page and route do not exist", async ({ browser, page }) => {
    await asStaff(browser, page);
    await page.goto("/admin");
    await expect(page.getByRole("link", { name: "Табло" }).or(page.getByRole("link", { name: "CRM" })).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Днес", exact: true })).toHaveCount(0);
    expect((await page.request.get("/api/admin/crm/today")).status()).toBe(404);
    expect(await (await page.request.get("/api/admin/crm/features")).json()).toEqual({ today: false, proposal_documents: false });
  });
});

test.describe("switched on (commercial test stack)", () => {
  test.skip(!commercial || !email || !password, "needs the commercial test stack and the bootstrap administrator");
  test.describe.configure({ mode: "serial" });
  const company = `Днес Фирма ${Date.now()}`;
  let leadId = "";
  let state: Awaited<ReturnType<BrowserContext["storageState"]>>;

  test.beforeAll(async ({ browser, request }) => {
    const { token } = await (await request.get("/api/public/form-token")).json();
    const created = await request.post("/api/public/leads", {
      data: {
        service: "seo",
        name: "E2E Днес",
        company,
        email: "e2e.today@example.com",
        message: "Автоматизиран E2E тест за екрана с работата за деня и записаните отговори.",
        privacy_acknowledged: true,
        marketing_consent: false,
        website: "",
        form_token: token,
      },
    });
    expect(created.status(), await created.text()).toBe(201);
    const context = await browser.newContext();
    const page = await context.newPage();
    await login(page);
    state = await context.storageState();
    const list = (await (await page.request.get(`/api/admin/leads?q=${encodeURIComponent(company)}`)).json()) as { items: { id: string }[] };
    leadId = list.items[0].id;
    await context.close();
  });

  const session = async (browser: Browser, viewport = { width: 1280, height: 900 }) => (await browser.newContext({ storageState: state, viewport })).newPage();

  test("a new enquiry is listed with the reason, and a recorded reply moves it", async ({ browser }) => {
    const page = await session(browser);
    await page.goto("/admin");
    await page.getByRole("link", { name: "Днес", exact: true }).click();
    await page.waitForURL(/\/admin\/today$/);
    const row = page.locator("[data-lead]").filter({ has: page.locator(`a[href="/admin/leads/${leadId}"]`) });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText("Ново запитване без отговорник");
    // No personal data of the client on the screen.
    expect(await page.getByTestId("today").textContent()).not.toMatch(/e2e\.today@example\.com|E2E Днес/);

    await page.goto(`/admin/leads/${leadId}`);
    const work = page.getByTestId("lead-work");
    await expect(work.getByTestId("work-first-reply")).toContainText("Още няма");
    await expect(work).toContainText("Автоматичното потвърждение от сайта не се брои за отговор.");
    await work.getByRole("combobox", { name: "Как", exact: true }).selectOption("phone");
    await work.getByRole("button", { name: "Запишете", exact: true }).click();
    await expect(work.getByText("Записано.")).toBeVisible();
    await expect(work.getByTestId("work-turn")).toHaveText("Чакаме клиента.");
    await expect(work.getByTestId("work-first-reply")).toContainText("телефон");
  });

  test("a second employee is told about the newer entry instead of overwriting it", async ({ browser }) => {
    const [first, second] = [await session(browser), await session(browser)];
    for (const page of [first, second]) {
      await page.goto(`/admin/leads/${leadId}`);
      await expect(page.getByTestId("lead-work")).toBeVisible();
    }
    for (const page of [first, second]) {
      const work = page.getByTestId("lead-work");
      await work.getByLabel("Какво записвате").selectOption("correction");
      await work.getByRole("combobox", { name: "Кой е на ход", exact: true }).selectOption("team");
      await work.getByLabel("Причина", { exact: true }).fill("Ще изпратим примери");
      await work.getByRole("button", { name: "Запишете", exact: true }).click();
    }
    await expect(first.getByTestId("lead-work").getByText("Записано.")).toBeVisible();
    await expect(second.getByTestId("lead-work").getByRole("alert")).toContainText("Друг служител току-що записа нещо тук.");
    await expect(second.getByTestId("work-history").locator("[data-entry]")).toHaveCount(2);
  });

  for (const width of [320, 768, 1440]) {
    test(`axe and no horizontal scroll at ${width} px`, async ({ browser }) => {
      const page = await session(browser, { width, height: 900 });
      for (const [path, id] of [["/admin/today", "today"], [`/admin/leads/${leadId}`, "lead-work"]] as const) {
        await page.goto(path);
        await expect(page.getByTestId(id)).toBeVisible();
        const results = await new AxeBuilder({ page }).include(`[data-testid="${id}"]`).withTags(TAGS).analyze();
        expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), path).toEqual([]);
        const sizes = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
        expect(sizes.scroll, `${path} @${width}`).toBeLessThanOrEqual(sizes.client);
      }
    });
  }
});
