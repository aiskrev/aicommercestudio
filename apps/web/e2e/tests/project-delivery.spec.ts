import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";

import { closePages, CRITERION, customer, seedProject, staff, staffCall } from "./support/delivery";

// The delivery side of a customer's project (docs/COMMERCIAL_PROJECTS.md): what is expected from whom, a scope change
// with its effect, results per criterion, the handover list, and an empty page after the access ends. Needs the legal
// e2e stack with PROJECT_CHANGES_ENABLED: scripts/test-legal-e2e.ps1.
const legalStack = process.env.E2E_LEGAL_STACK === "1" && Boolean(process.env.E2E_ACCOUNT_PASSWORD);
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];
const HANDOVER = ["code", "domain", "access", "instructions", "tests", "backups", "support_owner", "limitations"];

test.describe("the delivery side of a project", () => {
  test.skip(!legalStack, "needs the legal e2e stack (scripts/test-legal-e2e.ps1)");
  test.describe.configure({ mode: "serial" });
  test.afterEach(async ({ browser }) => closePages(browser));

  const title = `E2E изпълнение ${Date.now()}`;
  let projectId = "";
  const api = () => `/api/admin/projects/${projectId}`;
  const current = async (admin: Page) => (await admin.request.get(api())).json();
  const move = async (admin: Page, to: string, note?: string) => staffCall(admin, "post", `${api()}/transition`, { expected_revision: (await current(admin)).revision, to, note });
  const open = async (page: Page, path = "/bg/konto/izrabotka") => {
    await page.goto(`${path}?p=${projectId}`);
    await expect(page.getByTestId("project-detail")).toBeVisible();
  };

  test("the client sees what is expected and approves the scope from there with the keyboard", async ({ browser }) => {
    const { admin, project } = await seedProject(browser, title, true);
    projectId = project.id;
    const page = await customer(browser, "shopper");
    await open(page);
    await expect(page.getByTestId("project-doing")).toContainText("Подготвяме обхвата за вашето одобрение.");
    await expect(page.getByTestId("project-expected")).toContainText("В момента не чакаме нищо от вас.");
    await expect(page.getByTestId("project-dependencies")).toContainText("Достъп до домейна.");

    await move(admin, "awaiting_approval");
    await page.reload();
    const link = page.getByTestId("project-expected").getByRole("link", { name: "Към решението" });
    await link.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/#p-actions$/);
    await page.getByRole("checkbox", { name: /Потвърждавам, че мога да одобрявам/ }).check();
    await page.getByRole("button", { name: "Одобрявам обхвата" }).click();
    await expect(page.getByTestId("project-status")).toHaveText("Одобрен");
    await expect(page.getByTestId("project-confirmed")).toContainText("Обхват, версия");
  });

  test("a scope change shows its effect, is agreed once, and the accepted scope stays the same", async ({ browser }) => {
    const admin = await staff(browser);
    await move(admin, "in_progress");
    await admin.goto(`/admin/projects?id=${projectId}`);
    const form = admin.getByTestId("change-form");
    await form.getByLabel("Заглавие").fill("Още един език");
    await form.getByLabel("Какво се променя в обхвата").fill("Всички страници и на немски.");
    await form.getByLabel("Цена").selectOption("increase");
    await form.getByLabel("Сума в евро").fill("450,00");
    await form.getByLabel("Срок").selectOption("longer");
    await form.getByLabel("Дни").fill("10");
    await form.getByRole("button", { name: "Запази черновата" }).click();
    await admin.getByTestId("changes-admin").getByRole("button", { name: "Предложи на клиента" }).click();
    await expect(admin.getByTestId("changes-admin").locator('[data-state="proposed"]')).toBeVisible();

    const page = await customer(browser, "shopper");
    await open(page);
    const scope = await page.locator('[data-section="scope"]').textContent();
    await expect(page.getByTestId("project-expected")).toContainText("Отговорете на предложената промяна „Още един език“.");
    const changes = page.getByTestId("project-changes");
    await expect(changes.locator('[data-field="price"]')).toContainText("По-висока с 450,00");
    await expect(changes.locator('[data-field="time"]')).toHaveText("По-дълъг, дни: 10");
    await changes.getByRole("button", { name: "Съгласни сме" }).click();
    await expect(changes.getByRole("alert")).toHaveText("Потвърдете изявлението, за да продължите.");
    await changes.getByRole("checkbox").check();
    await changes.getByRole("button", { name: "Съгласни сме" }).click();
    await expect(changes.locator('[data-state="agreed"]')).toBeVisible();
    await expect(changes.getByRole("button")).toHaveCount(0);
    expect(await page.locator('[data-section="scope"]').textContent()).toBe(scope);
    await expect(page.getByTestId("project-confirmed")).toContainText("Промяна „Още един език“");
  });

  test("results and the handover list reach the client, internal notes do not", async ({ browser }) => {
    const admin = await staff(browser);
    let project = await current(admin);
    project = await staffCall(admin, "put", `${api()}/results`, { expected_revision: project.revision, links: [{ criterion: 0, milestone_id: project.milestones[0].id }] });
    project = await staffCall(admin, "put", `${api()}/handover`, {
      expected_revision: project.revision,
      items: HANDOVER.map((key) => ({ key, state: "ready", holder: "client", note: `Описано: ${key}`, internal_note: "Вътрешно за предаването" })),
    });
    const page = await customer(browser, "shopper");
    await open(page);
    await expect(page.getByTestId("project-results")).toContainText(CRITERION);
    await expect(page.getByTestId("project-results")).toContainText("Етап „Дизайн“");
    await expect(page.getByTestId("project-handover")).toHaveCount(0);

    project = await move(admin, "client_review", "Сайтът е готов за преглед.");
    await staffCall(admin, "post", `${api()}/handover/publication`, { expected_revision: project.revision, published: true });
    await page.reload();
    await expect(page.getByTestId("project-handover").locator("[data-key]")).toHaveCount(HANDOVER.length);
    await expect(page.getByTestId("project-detail")).not.toContainText("Вътрешно за предаването");
    expect(await (await page.request.get(`/api/projects/${projectId}`)).text()).not.toContain("internal_note");
  });

  test("the page works at 320 px in both languages and themes, without axe findings", async ({ browser }) => {
    const page = await customer(browser, "shopper", { width: 320, height: 800 });
    for (const [path, scheme] of [["/bg/konto/izrabotka", "dark"], ["/en/account/delivery", "light"]] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await open(page, path);
      await expect(page.locator("input[type=file]").first()).toBeVisible(); // the documents come last and hold the widest field
      const sizes = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
      expect(sizes.scroll).toBeLessThanOrEqual(sizes.client);
      expect((await new AxeBuilder({ page }).withTags(TAGS).analyze()).violations.map((violation) => violation.id)).toEqual([]);
    }
  });

  test("signing out leaves nothing on the page, in another tab or behind the back button", async ({ browser }) => {
    const page = await customer(browser, "shopper");
    await open(page);
    const second = await page.context().newPage();
    await open(second);
    await page.goto("/bg/konto/sigurnost");
    await page.getByRole("button", { name: "Изход", exact: true }).click();
    await page.waitForURL(/\/konto\/vhod/);
    await page.goBack().catch(() => null);
    await page.goBack().catch(() => null);
    await expect(page.getByText(title)).toHaveCount(0);
    // A headless tab does not change its visibility by itself, so the event is sent by hand.
    await second.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(second.getByTestId("project-detail")).toHaveCount(0);
    expect((await page.request.get(`/api/projects/${projectId}`)).status()).toBe(401);
  });
});
