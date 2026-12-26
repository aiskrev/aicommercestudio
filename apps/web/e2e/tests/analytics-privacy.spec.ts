import { expect, type Page, test } from "@playwright/test";

// What the anonymous statistics send, and what they must never do: get in the way of an enquiry, go on after a refusal,
// or carry anything a visitor typed (docs/ANALYTICS.md). The answer of the endpoint is replaced here, so every case runs
// on each stack and nothing is stored; the server's own rules are covered by apps/api/tests/test_analytics.py.
type Event = { type: string; path: string; label?: string; target?: string; referrer?: string };
type Answer = "on" | "off" | "broken" | "unreachable" | "silent";

async function endpoint(page: Page, answer: Answer) {
  const requests: Event[][] = [];
  await page.route("**/api/public/analytics", async (route) => {
    requests.push((route.request().postDataJSON() as { events: Event[] }).events);
    if (answer === "unreachable") return route.abort("connectionfailed");
    if (answer === "silent") return; // never answered
    await route.fulfill({ status: answer === "broken" ? 503 : 200, json: { enabled: answer !== "off" } });
  });
  return { requests, events: () => requests.flat(), labels: () => requests.flat().filter((event) => event.type === "tool").map((event) => event.label) };
}
const refuse = (page: Page, on = true) => page.evaluate((value) => Object.defineProperty(navigator, "globalPrivacyControl", { value, configurable: true }), on);

const ANSWERS: [string, string][] = [
  ["Tasks per month", "2173"],
  ["Average time per task", "13"],
  ["Fully loaded hourly labour cost", "27"],
  ["Share of tasks automated", "61"],
  ["Time reduction per automated task", "71"],
];

async function sendEnquiry(page: Page) {
  await page.locator("#contact-service").selectOption("automation");
  await page.locator("#contact-name").fill("Measured Visitor");
  await page.locator("#contact-company").fill("Measured Company"); // required unless CONTACT_COMPANY_OPTIONAL is on
  await page.locator("#contact-email").fill(`analytics-${Date.now()}@example.com`);
  await page.locator("#contact-message").fill("Secret plan with a budget of 48213 euro.");
  await page.locator("#contact-privacy_acknowledged").check();
  await page.locator("form button[type=submit]").click();
}
/** The default stack takes five enquiries an hour from one address; the commercial test stack takes these too. */
const needsManyEnquiries = () => test.skip(process.env.E2E_COMMERCIAL_STACK !== "1", "sends more enquiries than the default stack accepts");
const saved = (page: Page) => expect(page.getByTestId("contact-success")).toBeVisible({ timeout: 15_000 });

for (const answer of ["off", "broken", "unreachable", "silent"] as const) {
  test(`an enquiry is saved while the statistics are ${answer}`, async ({ page }) => {
    needsManyEnquiries();
    const { requests } = await endpoint(page, answer);
    await page.goto("/en/contact");
    await expect.poll(() => requests.length, { timeout: 10_000 }).toBeGreaterThan(0);
    await sendEnquiry(page);
    await saved(page);
    if (answer === "off") {
      await page.waitForTimeout(4500);
      expect(requests, "nothing after the server said it is off").toHaveLength(1);
    }
  });
}

test("a refusal sends nothing, from the first page to a saved enquiry", async ({ page }) => {
  needsManyEnquiries();
  await page.addInitScript(() => Object.defineProperty(navigator, "globalPrivacyControl", { value: true, configurable: true }));
  const { requests } = await endpoint(page, "on");
  await page.goto("/en");
  await page.getByTestId("goal-support").check({ force: true });
  await page.goto("/en/contact");
  await sendEnquiry(page);
  await saved(page);
  await page.waitForTimeout(4500);
  expect(requests).toEqual([]);
});

test("a refusal on an open page stops the measuring there and then", async ({ page }) => {
  const { requests } = await endpoint(page, "on");
  await page.goto("/en");
  await expect.poll(() => requests.length, { timeout: 10_000 }).toBe(1);
  await page.getByTestId("goal-support").check({ force: true });
  await refuse(page);
  await page.waitForTimeout(4500);
  await page.getByTestId("goal-new_site").check({ force: true });
  await page.waitForTimeout(4500);
  expect(requests).toHaveLength(1);
});

test("a lost answer counts once, only after the enquiry is saved, and no typed value is ever sent", async ({ page }) => {
  needsManyEnquiries();
  const { events, labels } = await endpoint(page, "on");
  await page.goto("/en/tools/roi-calculator?utm_source=letter&email=me@example.com");
  for (const [label, value] of ANSWERS) await page.getByLabel(label).fill(value);
  await page.goto("/en/contact");
  let attempts = 0;
  await page.route("**/api/public/leads*", (route) => (++attempts === 1 ? route.abort("connectionfailed") : route.continue()));
  await sendEnquiry(page);
  await expect(page.locator("form [role=alert]").first()).toBeVisible();
  await page.waitForTimeout(4500);
  expect(labels(), "nothing is counted for an enquiry that was not saved").not.toContain("funnel:consultation_requested");
  await page.locator("form button[type=submit]").click();
  await saved(page);
  await expect.poll(() => labels().filter((label) => label === "funnel:consultation_requested").length, { timeout: 10_000 }).toBe(1);
  expect(labels().filter((label) => label === "funnel:contact_started")).toHaveLength(1);

  const all = JSON.stringify(events());
  for (const typed of ["Measured", "example.com", "Secret", "48213", "2173", "utm_source", "?"]) expect(all, typed).not.toContain(typed);
  for (const event of events()) expect(event.path).toMatch(/^\/en(\/[a-z0-9-]+)*$/);
});

test("Back is a new view of the same page, and a goal is counted once per choice", async ({ page }) => {
  const { events, labels } = await endpoint(page, "on");
  await page.goto("/en");
  // The first view has arrived: from here on the page moves without a reload and every event is seen.
  await expect.poll(() => events().length, { timeout: 20_000 }).toBe(1);
  await page.getByTestId("goal-support").check({ force: true });
  await page.getByTestId("goal-best").click();
  await expect(page).toHaveURL(/\/en\/care-plans$/);
  await page.waitForTimeout(1600);
  await page.goBack();
  await expect(page.getByTestId("goal-support")).toBeChecked();
  await expect.poll(() => events().filter((event) => event.type === "view").map((event) => event.path), { timeout: 20_000 }).toEqual(["/en", "/en/care-plans", "/en"]);
  expect(labels().filter((label) => label?.startsWith("funnel:goal_selected"))).toEqual(["funnel:goal_selected=support"]);
});
