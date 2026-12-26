import AxeBuilder from "@axe-core/playwright";
import { type APIRequestContext, expect, type Page, test } from "@playwright/test";

// Project brief (/bg/proektno-rezyume ↔ /en/project-summary): from a tool result to one enquiry in the CRM. Off by
// default: the first block runs on the default stack; the rest needs the commercial test stack.
const commercial = process.env.E2E_COMMERCIAL_STACK === "1";
const email = process.env.ADMIN_BOOTSTRAP_EMAIL ?? "";
const password = process.env.ADMIN_BOOTSTRAP_PASSWORD ?? "";

const VALUES_BG: [string, string][] = [
  ["Задачи на месец", "2000"],
  ["Средно време за задача", "12"],
  ["Пълна цена на час труд", "25"],
  ["Дял на автоматизираните задачи", "60"],
  ["Намаление на времето за автоматизирана задача", "70"],
  ["Време за човешки преглед", "2"],
  ["Дял на изключенията и преработката", "0"],
  ["Еднократни разходи за внедряване", "15000"],
  ["Месечни разходи за AI, API и инфраструктура", "300"],
  ["Месечни разходи за поддръжка", "200"],
];

type Fact = { key: string; origin: string; value: unknown };
type Lead = { id: string; reference: string; company: string | null; project_brief: { goal: string | null; items: { tool: string; check: string; facts: Fact[] }[] } | null };

async function leadsOf(request: APIRequestContext, address: string): Promise<Lead[]> {
  const login = await request.post("/api/admin/auth/login", { data: { email, password } });
  expect(login.status(), "staff sign-in").toBe(200);
  const list = await (await request.get(`/api/admin/leads?q=${encodeURIComponent(address)}`)).json();
  return Promise.all(list.items.map(async (lead: { id: string }) => (await request.get(`/api/admin/leads/${lead.id}`)).json()));
}

async function calculateRoi(page: Page) {
  await page.goto("/bg/instrumenti/roi-kalkulator");
  for (const [label, value] of VALUES_BG) await page.getByLabel(label).fill(value);
  await page.getByRole("radio", { name: "12 месеца" }).check();
  await page.getByRole("radio", { name: "50%" }).check();
  await expect(page.getByTestId("roi-net-monthly")).toHaveText("1100 €");
}

async function fillContact(page: Page, address: string, company?: string) {
  await page.locator("#contact-name").fill("Тест Резюме");
  if (company) await page.locator("#contact-company").fill(company);
  await page.locator("#contact-email").fill(address);
  await page.locator("#contact-message").fill("Въвеждаме поръчките ръчно в складовата програма.");
  await page.locator("#contact-privacy_acknowledged").check();
}

test.describe("switched off (the default)", () => {
  test.skip(commercial, "the default stack only");

  test("no page, no button, no sitemap entry", async ({ page, request }) => {
    for (const path of ["/bg/proektno-rezyume", "/en/project-summary"]) expect((await page.goto(path))?.status(), path).toBe(404);
    await calculateRoi(page);
    await expect(page.getByTestId("add-to-brief")).toHaveCount(0);
    expect(await (await request.get("/sitemap.xml")).text()).not.toContain("proektno-rezyume");
  });
});

test.describe("switched on (commercial test stack)", () => {
  test.skip(!commercial, "needs the commercial test stack");

  test("ROI → summary → enquiry → exactly one CRM record, after a double click and a lost answer", async ({ page, request }) => {
    const address = `brief-${Date.now()}@example.com`;
    await calculateRoi(page);
    await page.getByRole("button", { name: "Добави към запитване" }).click();
    await page.getByRole("link", { name: "Преглед на резюмето" }).click();
    await expect(page).toHaveURL(/\/bg\/proektno-rezyume$/);

    const roi = page.getByTestId("brief-item-roi");
    await expect(roi).toContainText(/1\s100\s€/);
    // The visitor leaves one line out and says why they are here.
    await roi.getByRole("checkbox", { name: /Месечни разходи за поддръжка/ }).uncheck();
    await page.getByLabel("Цел", { exact: true }).selectOption("stop_manual_entry");
    expect((await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze()).violations).toEqual([]);

    await page.getByRole("link", { name: "Приложи към запитване" }).click();
    await expect(page.getByTestId("contact-brief")).toHaveAttribute("data-attached", "true");
    await fillContact(page, address, "Тестова фирма");

    // The API stores the first request, but its answer never reaches the browser.
    const bodies: string[] = [];
    await page.route("**/api/public/leads", async (route) => {
      bodies.push(route.request().postData() ?? "");
      if (bodies.length > 1) return route.continue();
      await route.fetch();
      await route.abort("connectionreset");
    });
    await page.locator("button[type=submit]").dblclick();
    await expect(page.locator("form").getByRole("alert")).toBeVisible();
    expect(bodies).toHaveLength(1); // the double click is one request
    await expect(page.locator("#contact-email")).toHaveValue(address);
    await page.locator("button[type=submit]").click();
    await expect(page.getByTestId("contact-success")).toBeVisible();
    expect(await page.evaluate(() => Object.keys(window.sessionStorage))).not.toContain("acs:brief:v1");
    expect(page.url()).not.toMatch(/1100|25|15000/);

    const [lead, ...others] = await leadsOf(request, address);
    expect(others).toHaveLength(0);
    await expect(page.getByTestId("contact-success")).toContainText(lead.reference);
    expect(lead.project_brief?.goal).toBe("stop_manual_entry");
    const [item] = lead.project_brief!.items;
    expect(item).toMatchObject({ tool: "roi" });
    const keys = item.facts.map((fact) => fact.key);
    expect(keys).toContain("net_monthly");
    expect(keys).not.toContain("maintenance_cost");
    expect(keys).not.toContain("hourly_cost");
    expect(item.facts.find((fact) => fact.key === "net_monthly")).toMatchObject({ origin: "calculated", value: 1100 });

    // The same visitor asks for something else: a second enquiry, not a duplicate.
    await page.goto("/bg/kontakti");
    await page.locator("#contact-service").selectOption("seo");
    await fillContact(page, address, "Тестова фирма");
    await page.locator("button[type=submit]").click();
    await expect(page.getByTestId("contact-success")).toBeVisible();
    const all = await leadsOf(request, address);
    expect(all).toHaveLength(2);
    expect(all.filter((entry) => entry.project_brief)).toHaveLength(1);
  });

  test("the CRM shows what was entered and what was calculated", async ({ page }) => {
    const address = `brief-crm-${Date.now()}@example.com`;
    await calculateRoi(page);
    await page.getByRole("button", { name: "Добави към запитване" }).click();
    await page.getByRole("link", { name: "Преглед на резюмето" }).click();
    await page.getByRole("link", { name: "Приложи към запитване" }).click();
    await fillContact(page, address, "Тестова фирма");
    await page.locator("button[type=submit]").click();
    const success = page.getByTestId("contact-success");
    await expect(success).toBeVisible();
    const [lead] = await leadsOf(page.request, address);
    await page.goto(`/admin/leads/${lead.id}`);
    const panel = page.getByTestId("lead-brief-roi");
    await expect(panel).toContainText("Въведено от клиента");
    await expect(panel).toContainText("Изчислено или от каталог");
    await expect(panel).toContainText(/1\s100\s€/);
  });

  test("without amounts: none in the request, the address or the storage of the sent page", async ({ page, request }) => {
    const address = `brief-noamount-${Date.now()}@example.com`;
    await calculateRoi(page);
    await page.getByRole("button", { name: "Добави към запитване" }).click();
    await page.goto("/en/project-summary");
    await page.getByRole("button", { name: "Leave the amounts out" }).click();
    await page.getByRole("link", { name: "Attach to an enquiry" }).click();
    await fillContact(page, address, "Test company");
    const sent = page.waitForRequest((request) => request.url().endsWith("/api/public/leads"));
    await page.locator("button[type=submit]").click();
    const body = (await sent).postData() ?? "";
    await expect(page.getByTestId("contact-success")).toBeVisible();
    for (const amount of ["15000", "hourly_cost", "implementation_cost", "net_monthly", "1100"]) expect(body).not.toContain(amount);
    const [lead] = await leadsOf(request, address);
    expect(lead.project_brief!.items[0].facts.map((fact) => fact.key)).toContain("payback_months");
  });

  test("a consultation without a company stores no company", async ({ page, request }) => {
    const address = `brief-person-${Date.now()}@example.com`;
    await page.goto("/bg/kontakti?usluga=automation");
    await page.locator("#contact-service").selectOption("automation");
    const questions = page.getByTestId("service-questions");
    await expect(questions).toBeVisible();
    await questions.getByLabel(/Колко често/).selectOption("unknown");
    await fillContact(page, address);
    await expect(page.locator("#contact-marketing_consent")).not.toBeChecked();
    await page.locator("button[type=submit]").click();
    await expect(page.getByTestId("contact-success")).toBeVisible();
    const [lead] = await leadsOf(request, address);
    expect(lead.company).toBeNull();
  });
});
