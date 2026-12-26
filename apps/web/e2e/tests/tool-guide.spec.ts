import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

/** "Which tool should I start with?" on the tools page: optional questions, one recommendation, keyboard, 320 px. */
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

test("the guide recommends one tool with a reason and leads to it", async ({ page }) => {
  await page.goto("/bg/instrumenti#koi-instrument");
  const guide = page.locator("#koi-instrument");
  await expect(guide.getByRole("heading", { level: 2, name: "С кой инструмент да започна?" })).toBeInViewport();
  await expect(guide.getByRole("group")).toHaveCount(3);
  await expect(guide.getByRole("link", { name: "Вижте всички инструменти (15)" })).toHaveAttribute("href", "#vsichki-instrumenti");

  await guide.getByRole("radio", { name: "По-малко ръчна работа" }).check();
  await guide.getByRole("radio", { name: "Ефект и разходи в пари" }).check();
  await guide.getByRole("button", { name: "Покажете препоръка" }).click();
  const result = guide.getByTestId("tool-guide-result");
  await expect(result).toHaveAttribute("data-tool", "roi");
  await expect(result.getByRole("heading", { level: 3 })).toBeFocused();
  await expect(result).toContainText("Какво ще ви трябва");
  await expect(guide.getByTestId("tool-guide-alternatives").getByRole("listitem")).toHaveCount(2);

  // The answers stay in the page: neither the address nor the storage of the browser holds them.
  expect(new URL(page.url()).search).toBe("");
  expect(await page.evaluate(() => JSON.stringify({ ...window.localStorage, ...window.sessionStorage }))).not.toContain("manual_work");

  await result.getByRole("link", { name: "Към инструмента" }).click();
  await expect(page).toHaveURL(/\/bg\/instrumenti\/roi-kalkulator$/);
});

test("the guide works with the keyboard and without a single answer", async ({ page }) => {
  await page.goto("/en/tools");
  const guide = page.locator("#koi-instrument");
  await guide.getByRole("radio", { name: "Skip" }).first().focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press("Tab");
  await expect(guide.getByRole("button", { name: "Show a recommendation" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(guide.getByTestId("tool-guide-result")).toContainText("You skipped the questions");
  expect(await guide.innerText()).not.toMatch(/[Ѐ-ӿ]/);
});

test("the guide fits 320 px and has no accessibility violations", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/bg/instrumenti");
  await page.locator("#koi-instrument").getByRole("button", { name: "Покажете препоръка" }).click();
  await expect(page.getByTestId("tool-guide-result")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  const { violations } = await new AxeBuilder({ page }).include("#koi-instrument").withTags(TAGS).analyze();
  expect(violations).toEqual([]);
});
