import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

// The owner's control panel (docs/CONTROL_PANEL.md). Every record the browser tests create uses an example.com address,
// so the business figures must leave them out and say how many were left out.
const email = process.env.ADMIN_BOOTSTRAP_EMAIL ?? "";
const password = process.env.ADMIN_BOOTSTRAP_PASSWORD ?? "";

async function open(page: Page) {
  const login = await page.request.post("/api/admin/auth/login", { data: { email, password } });
  expect(login.status(), "staff sign-in").toBe(200);
  await page.goto("/admin/control");
  await expect(page.getByTestId("control-excluded")).toBeVisible();
}

test("figures carry their source, demonstration records are left out, and the page is accessible", async ({ page }) => {
  await open(page);
  await expect(page.getByRole("heading", { level: 1, name: "Контролен панел" })).toBeVisible();
  await expect(page.getByTestId("metric-accepted_value")).toContainText("Няма източник");
  await expect(page.getByTestId("metric-received")).toContainText("Няма източник");
  await expect(page.getByTestId("control-modules").getByRole("listitem")).toHaveCount(13);
  await expect(page.getByTestId("control-technical")).toContainText("site-check --base");
  expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations).toEqual([]);
});

test("the export follows the chosen period and holds no address", async ({ page }) => {
  await open(page);
  await page.getByLabel("От", { exact: true }).fill("2026-01-01");
  await page.getByLabel("До", { exact: true }).fill("2026-01-31");
  await page.getByRole("button", { name: "Покажи", exact: true }).click();
  await expect(page.getByTestId("metric-enquiries_new")).toContainText("0");
  const link = page.getByRole("link", { name: "Изтегли CSV" });
  await expect(link).toHaveAttribute("href", /from=2026-01-01&to=2026-01-31$/);
  const file = await page.request.get((await link.getAttribute("href"))!);
  expect(file.status()).toBe(200);
  const text = await file.text();
  expect(text.split("\n")[0]).toBe("section,key,basis,unit,value,counted,of,status");
  expect(text).not.toContain("@");
});

test("nothing is wider than the screen on a phone, a tablet and at 200% zoom", async ({ page }) => {
  await open(page);
  for (const width of [320, 390, 640, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `at ${width}px`).toBeLessThanOrEqual(0);
  }
});

test("without a session the figures answer 401", async ({ playwright, baseURL }) => {
  const anonymous = await playwright.request.newContext({ baseURL });
  for (const path of ["business", "business.csv", "technical"]) expect((await anonymous.get(`/api/admin/control/${path}`)).status(), path).toBe(401);
  await anonymous.dispose();
});
