import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// The invented example of the monthly report on the AI Managed Services page (docs/VALUE_REPORT.md). The real reports
// are covered in portal.spec.ts, on the stack with the client portal on.
const PAGES = [
  { path: "/bg/uslugi/ai-managed-services", label: "Примерни данни", open: "Вижте примерен отчет", missing: "Не е измерено" },
  { path: "/en/services/ai-managed-services", label: "Example data", open: "See an example report", missing: "Not measured" },
];

for (const { path, label, open, missing } of PAGES) {
  test(`the example report is labelled and opens with the keyboard at 320 px (${path})`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto(path);
    const box = page.getByTestId("value-report-example");
    await expect(box.getByText(label, { exact: true })).toBeVisible();
    await expect(box.getByTestId("value-report")).toBeHidden();
    await box.getByText(open).focus();
    await page.keyboard.press("Enter");
    await expect(box.getByTestId("value-report")).toBeVisible();
    await expect(box.getByTestId("value-report-synthetic")).toBeVisible();
    await expect(box.locator('[data-metric="availability"]')).toContainText("99");
    await expect(box.locator('[data-metric="support_cost"] [data-value]')).toHaveText(missing);
    const sizes = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
    expect(sizes.scroll).toBeLessThanOrEqual(sizes.client);
    const results = await new AxeBuilder({ page }).include('[data-testid="value-report-example"]').withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(results.violations.map((violation) => violation.id)).toEqual([]);
  });
}
