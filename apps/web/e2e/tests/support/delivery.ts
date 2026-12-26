import { type Browser, expect, type Page } from "@playwright/test";

// Shared by the delivery-project specs (legal e2e stack): a staff session, a synthetic customer session and a project
// that staff created and moved with the API.
export const ADMIN_EMAIL = process.env.ADMIN_BOOTSTRAP_EMAIL ?? "";
const ADMIN_PASSWORD = process.env.ADMIN_BOOTSTRAP_PASSWORD ?? "";
export const OWNER = "shopper.legal-e2e@example.com";

export async function staff(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/admin/login");
  await page.getByLabel("Имейл").fill(ADMIN_EMAIL);
  await page.getByLabel("Парола").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Вход" }).click();
  await page.waitForURL(/\/admin$/);
  return page;
}

export async function staffCall(page: Page, method: "post" | "put" | "patch", path: string, data?: object) {
  const csrf = (await page.context().cookies()).find((cookie) => cookie.name === "acs_csrf")?.value ?? "";
  const response = await page.request[method](path, { data, headers: { "X-CSRF-Token": csrf } });
  expect(response.status(), await response.text()).toBeLessThan(300);
  return response.json();
}

export async function customer(browser: Browser, name: string, viewport = { width: 1280, height: 900 }): Promise<Page> {
  const context = await browser.newContext({ viewport });
  const page = await context.newPage();
  await page.goto("/bg/konto/vhod");
  await page.getByLabel("Имейл", { exact: true }).fill(`${name}.legal-e2e@example.com`);
  await page.getByLabel("Парола").fill(process.env.E2E_ACCOUNT_PASSWORD ?? "");
  await page.getByRole("button", { name: "Вход" }).click();
  await page.waitForURL(/\/bg\/konto$/);
  return page;
}

export const CRITERION = "Формата за запитване изпраща съобщение.";
const CONTENT = {
  scope: "Нов бизнес сайт с форма за запитване.",
  deliverables: ["Работещ сайт"],
  assumptions: ["Съдържанието идва от клиента."],
  exclusions: ["Онлайн магазин."],
  dependencies: ["Достъп до домейна."],
  responsibilities: [{ party: "client", item: "Определя отговорник за проекта." }],
  acceptance_criteria: [CRITERION],
  milestones: [{ title: "Дизайн", description: "Макети на страниците.", indicative_timing: "уточнява се" }],
  risks: [{ risk: "Закъснение на съдържанието", mitigation: "Съгласуваме датите предварително." }],
  commercial: { pricing_basis: "Фиксирана цена за описания обхват, записана от човек.", payment_terms: "По договор.", validity: "", notes: "" },
};

/** A proposal that staff approve and publish and the client accepts: a project starts from nothing less. */
async function acceptedQuotation(admin: Page, lead: string): Promise<string> {
  const proposals = `/api/admin/leads/${lead}/proposals`;
  let proposal = await staffCall(admin, "post", proposals, { kind: "proposal", title: "Оферта за нов сайт", content: CONTENT });
  for (const [action, extra] of [["submit", {}], ["approve", { note: "Прегледана", acknowledge_warnings: true }]] as const) {
    proposal = await staffCall(admin, "post", `${proposals}/${proposal.id}/transition`, { action, expected_revision: proposal.revision, ...extra });
  }
  const published = await staffCall(admin, "post", `${proposals}/${proposal.id}/quotation`, { expected_revision: proposal.revision });
  const decision = await admin.request.post("/api/public/quotations/decision", { data: { token: published.token, decision: "accept", name: "Мария Иванова", confirmed: true } });
  expect(decision.status(), await decision.text()).toBe(200);
  return published.quotation.id as string;
}

/** An inquiry from the owner's own address, then a project on it created (and optionally moved) by staff. */
export async function seedProject(browser: Browser, title: string, move: boolean) {
  const admin = await staff(browser);
  const token = (await (await admin.request.get("/api/public/form-token")).json()).token as string;
  const sent = await admin.request.post("/api/public/quote-requests", {
    data: {
      service: "business_websites",
      name: "E2E Проекти",
      company: "Проектна фирма",
      email: OWNER,
      message: "Искаме оферта за нов бизнес сайт с форма за запитване.",
      privacy_acknowledged: true,
      marketing_consent: false,
      website: "",
      form_token: token,
      platform: "custom",
      budget_range: "2500_10000",
      timeline: "flexible",
    },
  });
  expect(sent.status(), await sent.text()).toBe(201);
  const reference = (await sent.json()).reference as string;
  const leads = (await (await admin.request.get("/api/admin/leads")).json()).items as { id: string; reference: string }[];
  const lead = leads.find((item) => item.reference === reference);
  expect(lead).toBeTruthy();
  let project = await staffCall(admin, "post", `/api/admin/leads/${lead!.id}/projects`, {
    account_email: OWNER,
    title,
    summary: "Нов сайт за e2e проверка.",
    quotation_id: await acceptedQuotation(admin, lead!.id),
  });
  if (move) {
    project = await staffCall(admin, "put", `/api/admin/projects/${project.id}/milestones`, {
      expected_revision: project.revision,
      milestones: [{ title: "Дизайн", description: "Макети на страниците", indicative_timing: "2 седмици", status: "in_progress" }],
    });
    project = await staffCall(admin, "post", `/api/admin/projects/${project.id}/transition`, { expected_revision: project.revision, to: "quotation" });
    project = await staffCall(admin, "post", `/api/admin/projects/${project.id}/events`, { kind: "update", visibility: "client", body: "Започнахме подготовката." });
    await staffCall(admin, "post", `/api/admin/projects/${project.id}/events`, { kind: "update", visibility: "internal", body: "Вътрешна бележка за екипа." });
  }
  return { admin, project: project as { id: string; reference: string; revision: number } };
}

/** Every sign-in opens a context of its own; pages left open keep drawing and slow the next scenario down. */
export async function closePages(browser: Browser): Promise<void> {
  await Promise.all(browser.contexts().map((context) => context.close()));
}
