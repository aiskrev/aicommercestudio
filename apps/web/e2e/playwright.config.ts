import { defineConfig, devices } from "@playwright/test";

/**
 * Critical user journeys against a running stack (docker compose up).
 *   docker compose --profile test run --rm e2e
 * or locally: E2E_BASE_URL=http://localhost:3000 npx playwright test
 */
const runId = Math.floor(Math.random() * 250) + 1;
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
// The cookie notice is closed for every spec except cookie-notice.spec.ts, so it never covers controls.
const noticeClosed = {
  cookies: [{ name: "acs_cookie_notice", value: "1", domain: new URL(baseURL).hostname, path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" as const }],
  origins: [],
};

export default defineConfig({
  testDir: "./tests",
  fullyParallel: false,
  workers: 1, // the API applies rate limits per client
  retries: 0,
  // A machine that runs several stacks at once needs longer; the usual limits stay the default.
  timeout: Number(process.env.E2E_TEST_TIMEOUT_MS ?? 45_000),
  expect: { timeout: Number(process.env.E2E_EXPECT_TIMEOUT_MS ?? 5_000) },
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  use: {
    baseURL,
    storageState: noticeClosed,
    locale: "bg-BG",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    // Local stacks have no reverse proxy, so each run identifies as a distinct client for the
    // per-IP rate limiter. Behind the production reverse proxy this header is overwritten.
    extraHTTPHeaders: { "X-Forwarded-For": `10.99.${runId}.${Math.floor(Math.random() * 250) + 1}` },
  },
  projects: [
    { name: "desktop-chromium", use: { ...devices["Desktop Chrome"] }, testIgnore: /mobile\.spec\.ts/ },
    { name: "mobile-chromium", use: { ...devices["Pixel 7"] }, testMatch: /mobile\.spec\.ts/ },
    // The other engines run only when asked: E2E_BROWSERS=firefox,webkit (both are in the e2e image).
    ...(process.env.E2E_BROWSERS ?? "").split(",").filter((name) => name === "firefox" || name === "webkit").map((name) => ({
      name: `desktop-${name}`,
      use: { ...devices[name === "firefox" ? "Desktop Firefox" : "Desktop Safari"] },
      testMatch: /(layout-and-browsers|goal-choice|project-brief)\.spec\.ts/,
    })),
  ],
});
