import { expect, test } from "@playwright/test";

/** The page of the phone app: one public file for Android, a home screen icon for iPhone. Nothing is downloaded here. */
const PAGES = [
  { path: "/bg/prilozhenie", iphone: /няма отделно приложение/ },
  { path: "/en/app", iphone: /no separate app/i },
];

for (const { path, iphone } of PAGES) {
  test.describe(path, () => {
    test("the button, the short address and the QR band lead to the same file", async ({ page, request }) => {
      await page.goto(path);
      const file = await page.getByTestId("app-download").getAttribute("href");
      expect(file).toMatch(/^https:\/\/github\.com\/aiskrev\/aicommercestudio\/releases\/download\/app-v(\d+\.\d+\.\d+)\/aics-\1\.apk$/);
      const short = await request.get("/android.apk", { maxRedirects: 0 });
      expect(short.status()).toBe(302);
      expect(short.headers().location).toBe(file);
      await expect(page.getByTestId("app-band").locator(`a[href="${file}"]`)).toHaveCount(1);
      await expect(page.locator("main")).toContainText(/[0-9a-f]{64}/);
    });

    test("iPhone users are told how to add an icon and are sent to no store", async ({ page }) => {
      await page.goto(`${path}#iphone-title`);
      await expect(page.locator("#iphone-title")).toBeInViewport();
      await expect(page.locator("main")).toContainText(iphone);
      await expect(page.locator("main")).toContainText("Safari");
      expect(await page.locator('a[href*="apps.apple.com"], a[href*="play.google.com"], a[href*="testflight"]').count()).toBe(0);
    });

    test("fits a 320 px screen", async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 640 });
      await page.goto(path);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    });
  });
}
