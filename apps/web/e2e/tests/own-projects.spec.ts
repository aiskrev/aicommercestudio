import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// The studio's own projects (OWN_PROJECTS_ENABLED). The default stack has them off: seo.spec.ts expects 404 there.
// scripts/test-commercial-e2e.ps1 runs this file with the switch on.
test.skip(process.env.E2E_COMMERCIAL_STACK !== "1", "Needs the commercial stack (scripts/test-commercial-e2e.ps1).");

// The final state of the page is checked, not a frame of its entry animation.
test.use({ reducedMotion: "reduce" });

const STORY = { bg: "/bg/proekti/ai-commerce-studio", en: "/en/case-studies/ai-commerce-studio" };

test("the homepage leads to the list and the list to the story", async ({ page }) => {
  await page.goto("/bg");
  await page.getByTestId("flagged-ownProjects").click();
  await expect(page).toHaveURL(/\/bg\/proekti$/);
  await expect(page.getByTestId("own-project-kind")).toHaveText("Собствен продукт");
  await page.getByTestId("own-projects").getByRole("link").click();
  await expect(page).toHaveURL(new RegExp(`${STORY.bg}$`));
  await expect(page.getByText("не клиентска работа")).toBeVisible();
});

test("a draft is not in the pages, the structured data or the sitemap", async ({ request }) => {
  const draft = /moderna-kuhnya|Модерна кухня/i;
  for (const path of ["/bg", "/bg/proekti", "/en/case-studies", STORY.bg, STORY.en]) {
    const response = await request.get(path);
    expect(response.status(), path).toBe(200);
    expect(await response.text(), path).not.toMatch(draft);
  }
  // The sitemap is regenerated every 300 s: a stack started a moment ago still serves the build-time copy, without any
  // project. That it lists the published ones is checked in src/lib/own-projects.test.tsx.
  expect(await (await request.get("/sitemap.xml")).text()).not.toMatch(draft);
  for (const path of ["/bg/proekti/moderna-kuhnya", "/en/case-studies/moderna-kuhnya"]) expect((await request.get(path)).status(), path).toBe(404);
});

for (const width of [320, 768, 1440]) {
  test(`fits at ${width}px, loads its screenshots and has no accessibility violation`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const path of [STORY.bg, STORY.en, "/bg/proekti"]) {
      await page.goto(path);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), path).toBeLessThanOrEqual(0);
      for (const image of await page.locator("main img").all()) {
        await image.scrollIntoViewIfNeeded();
        await expect.poll(() => image.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBeGreaterThan(0);
      }
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      expect(results.violations.map((v) => v.id), path).toEqual([]);
    }
  });
}
