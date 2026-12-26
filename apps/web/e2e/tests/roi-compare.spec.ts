import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

/** Break-even volume and a second option in the ROI calculator. 100 tasks × 60 min × 5 €/h, 60% automated. */
const EXAMPLE = "100~60~5~60~100~0~0~1000~60~40~12~100";
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

test("the break-even volume is explained and follows the period", async ({ page }) => {
  await page.goto(`/bg/instrumenti/roi-kalkulator?r=${EXAMPLE}`);
  await expect(page.getByTestId("roi-net-monthly")).toHaveText("200 €");
  await expect(page.getByTestId("roi-break-even-volume")).toHaveText("62 задачи на месец");
  await expect(page.getByTestId("roi-break-even-check")).toContainText("при 61 е");
  await page.getByRole("radio", { name: "24 месеца" }).check();
  await expect(page.getByTestId("roi-break-even-volume")).toHaveText("48 задачи на месец");
});

test("two options are compared on the same basis, on a phone as well", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto(`/bg/instrumenti/roi-kalkulator?r=${EXAMPLE}`);
  const block = page.getByTestId("roi-comparison");
  await block.getByRole("button", { name: "Добавете втори вариант" }).click();
  await block.getByLabel("Вид решение: Вариант А").selectOption("ai_review");
  await block.getByLabel("Вид решение: Вариант Б").selectOption("rules");
  const fields = block.getByRole("group", { name: /Вариант Б: вашите стойности/ });
  for (const [label, value] of [
    ["Дял на автоматизираните задачи", "50"],
    ["Намаление на времето за автоматизирана задача", "100"],
    ["Време за човешки преглед", "0"],
    ["Дял на изключенията и преработката", "0"],
    ["Еднократни разходи за внедряване", "300"],
    ["Месечни разходи за AI, API и инфраструктура", "12,5"],
    ["Месечни разходи за поддръжка", "0"],
  ]) {
    await expect(fields.getByLabel(label)).toHaveValue("");
    await fields.getByLabel(label).fill(value);
  }
  await expect(block.getByTestId("roi-comparison-result")).toHaveAttribute("data-outcome", "b");
  await expect(block.getByTestId("roi-comparison-outcome")).toContainText("вариантът без AI е достатъчен");
  // The table scrolls inside its own region; the page does not.
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  expect(new URL(page.url()).search).toBe(`?r=${EXAMPLE}`);
  const { violations } = await new AxeBuilder({ page }).include("[data-testid='roi-comparison']").withTags(TAGS).analyze();
  expect(violations).toEqual([]);
});
