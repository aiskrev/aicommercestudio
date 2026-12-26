import { expect, test } from "@playwright/test";

/**
 * Results of several tools in one project summary. The summary is off by default: the first test runs on the default
 * stack, the rest needs the commercial test stack (scripts/test-commercial-e2e.ps1).
 */
const commercial = process.env.E2E_COMMERCIAL_STACK === "1";

test("no tool offers the summary while it is switched off", async ({ page }) => {
  test.skip(commercial, "the default stack only");
  await page.goto("/bg/instrumenti/ai-gotovnost?r=b444444444444");
  await expect(page.getByTestId("readiness-result")).toBeVisible();
  await expect(page.getByTestId("add-to-brief")).toHaveCount(0);
  await page.goto("/bg/ai-agenti");
  await expect(page.getByTestId("library-cards")).toBeVisible();
  await expect(page.getByRole("button", { name: "Избери този агент" })).toHaveCount(0);
});

test.describe("switched on (commercial test stack)", () => {
  test.skip(!commercial, "needs the commercial test stack (scripts/test-commercial-e2e.ps1)");

  test("agents, readiness and the ROI comparison meet in one summary, in both languages", async ({ page }) => {
    await page.goto("/bg/ai-agenti");
    const buttons = page.getByRole("button", { name: "Избери този агент" });
    await expect(buttons).toHaveCount(12);
    await buttons.first().click();
    await expect(buttons).toHaveCount(11);
    await buttons.first().click();
    await expect(buttons).toHaveCount(10);

    await page.goto("/bg/instrumenti/ai-gotovnost?r=b444444444444");
    await page.getByTestId("add-to-brief").getByRole("button").click();
    await expect(page.getByTestId("add-to-brief").getByRole("status")).toContainText("Нищо не е изпратено");

    await page.goto("/bg/instrumenti/roi-kalkulator?r=100~60~5~60~100~0~0~1000~60~40~12~100");
    const comparison = page.getByTestId("roi-comparison");
    await comparison.getByRole("button", { name: "Добавете втори вариант" }).click();
    await comparison.getByRole("button", { name: "Копирайте стойностите от вариант А" }).click();
    await comparison.getByTestId("add-to-brief").getByRole("button").click();
    await comparison.getByTestId("add-to-brief").getByRole("link").click();

    await expect(page).toHaveURL(/\/bg\/proektno-rezyume$/);
    for (const tool of ["agents", "readiness", "roi_comparison"]) await expect(page.getByTestId(`brief-item-${tool}`)).toBeVisible();
    await expect(page.getByTestId("brief-item-roi_comparison")).toContainText("62");

    await page.goto("/en/project-summary");
    const summary = page.getByTestId("project-brief");
    await expect(summary.getByTestId("brief-item-agents")).toBeVisible();
    expect(await summary.innerText()).not.toMatch(/[Ѐ-ӿ]/);
  });
});
