import { type Browser, type BrowserContext, expect, type Page } from "@playwright/test";

// One administrator sign-in for every spec that only needs to be signed in. The API allows ten sign-ins per address and
// per account in fifteen minutes, and the whole default suite runs within that time. The specs that test the sign-in
// itself still do it themselves.
type State = Awaited<ReturnType<BrowserContext["storageState"]>>;
let state: State | undefined;

export async function staffState(browser: Browser): Promise<State> {
  if (state) return state;
  const context = await browser.newContext();
  const data = { email: process.env.ADMIN_BOOTSTRAP_EMAIL ?? "", password: process.env.ADMIN_BOOTSTRAP_PASSWORD ?? "" };
  expect((await context.request.post("/api/admin/auth/login", { data })).status(), "staff sign-in").toBe(200);
  state = await context.storageState();
  await context.close();
  return state;
}

/** Adds the session to the page of the test. */
export async function asStaff(browser: Browser, page: Page): Promise<void> {
  await page.context().addCookies((await staffState(browser)).cookies);
}
