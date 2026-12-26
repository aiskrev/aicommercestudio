import { readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { render, screen, within } from "@testing-library/react";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { OWN_PROJECTS } from "@/content/own-projects";
import { type Locale, alternateLocalePath, locales } from "@/i18n/config";
import { ownProjectTexts } from "@/i18n/own-projects";
import { OWN_PROJECT_SLUGS } from "@/lib/own-project-slugs";
import { type OwnProject, ownProjectJsonLd, problems, publishable, publishedProjects } from "@/lib/own-projects";

const notFound = vi.hoisted(() => vi.fn(() => {
  throw new Error("404");
}));
// Vite gives a plain address for a picture; Next also gives its size.
vi.mock("next/image", () => ({ default: ({ src, alt, className }: { src: string; alt: string; className?: string }) => <img src={src} alt={alt} className={className} /> }));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), notFound, usePathname: () => "/bg" }));

const studio = OWN_PROJECTS.find((project) => project.slug === "ai-commerce-studio")!;
const drafts = OWN_PROJECTS.filter((project) => project.status === "draft");
/** Words that would give a draft away anywhere in public output. */
const DRAFT = /moderna-kuhnya|Модерна кухня|modern kitchen/i;

const on = () => vi.stubEnv("OWN_PROJECTS_ENABLED", "true");
const params = (locale: Locale, slug?: string) => ({ params: Promise.resolve(slug ? { locale, slug } : { locale }) }) as never;
async function index(locale: Locale) {
  const { default: Page } = await import("@/app/[locale]/proekti/page");
  return render((await Page(params(locale))) as ReactElement);
}
async function story(locale: Locale, slug: string) {
  const { default: Page } = await import("@/app/[locale]/proekti/[slug]/page");
  return render((await Page(params(locale, slug))) as ReactElement);
}
async function sitemapUrls() {
  const { default: sitemap } = await import("@/app/sitemap");
  return JSON.stringify(await sitemap());
}

afterEach(() => vi.unstubAllEnvs());

describe("rules for publishing an own project", () => {
  it("the studio's story passes; every draft names what is missing", () => {
    expect(problems(studio)).toEqual([]);
    expect(drafts.length).toBeGreaterThan(0);
    for (const draft of drafts) expect(problems(draft).length).toBeGreaterThan(1);
    expect(publishable(OWN_PROJECTS).map((project) => project.slug)).toEqual([...OWN_PROJECT_SLUGS]);
  });

  const figure = studio.figures[0];
  const cases: [string, Partial<OwnProject>][] = [
    ["a draft that is otherwise complete", { status: "draft" }],
    ["a missing fact", { missing: ["domain"] }],
    ["no text", { text: null }],
    ["a figure without a date", { figures: [{ ...figure, date: "" }] }],
    ["a figure without a method", { figures: [{ ...figure, method: { bg: "", en: "" } }] }],
    ["a figure without a public source", { figures: [{ ...figure, source: { url: "file:///report" } }] }],
    ["a built part without a public proof", { built: [{ ...studio.built[0], proof: { url: "http://localhost:3000" } }] }],
    ["nothing built", { built: [] }],
    ["no mobile screenshot", { shots: studio.shots.filter((shot) => shot.device === "desktop") }],
    ["a screenshot without a description", { shots: studio.shots.map((shot) => ({ ...shot, alt: { bg: "", en: "" } })) }],
  ];
  it.each(cases)("%s keeps the story out", (_, change) => {
    expect(publishable([{ ...studio, ...change }])).toEqual([]);
  });

  it("has every text in both languages, and calls nobody a client", () => {
    for (const project of publishable(OWN_PROJECTS)) {
      const { bg, en } = project.text;
      expect(Object.keys(bg).sort()).toEqual(Object.keys(en).sort());
      for (const key of ["constraints", "options", "why", "verify", "notShown"] as const) expect(en[key].length, key).toBe(bg[key].length);
      expect(bg.options.filter((option) => option.chosen)).toHaveLength(1);
      const english = JSON.stringify([en, project.built.map((item) => item.text.en), project.figures.map((item) => [item.value.en, item.metric.en, item.method.en]), project.shots.map((shot) => shot.alt.en)]);
      expect(english).not.toMatch(/[а-яА-Я]/);
      expect(JSON.stringify([bg, en])).not.toMatch(/наш клиент|за клиента|our client|for a client|%|€|EUR/i);
    }
  });
});

describe("while the switch is off", () => {
  it("there is no project page, no list and no sitemap entry", async () => {
    expect(publishedProjects()).toEqual([]);
    for (const locale of locales) {
      await expect(index(locale)).rejects.toThrow("404");
      await expect(story(locale, "ai-commerce-studio")).rejects.toThrow("404");
    }
    expect(await sitemapUrls()).not.toMatch(/proekti|case-studies/);
  });
});

describe("while the switch is on", () => {
  it.each(locales)("the list in %s shows the published story as the studio's own", async (locale) => {
    on();
    const { container } = await index(locale);
    const list = screen.getByTestId("own-projects");
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    expect(within(list).getByTestId("own-project-kind")).toHaveTextContent(ownProjectTexts[locale].kinds.own_product);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(ownProjectTexts[locale].title);
    expect(container.innerHTML).toContain('"@type":"CollectionPage"');
    expect(container.innerHTML).not.toMatch(DRAFT);
  });

  it.each(locales)("the story in %s gives every number a date, a method and a source, and every part a proof", async (locale) => {
    on();
    const { container } = await story(locale, "ai-commerce-studio");
    expect(container).toHaveTextContent(ownProjectTexts[locale].notClient);
    const figures = within(screen.getByTestId("own-figures")).getAllByRole("listitem");
    expect(figures).toHaveLength(studio.figures.length);
    figures.forEach((item, position) => {
      expect(item.querySelector("time")).toHaveAttribute("datetime", studio.figures[position].date);
      expect(item).toHaveTextContent(studio.figures[position].method[locale]);
      expect(within(item).getByRole("link")).toHaveAttribute("href", expect.stringMatching(/^(https:\/\/|\/(bg|en)\/)/));
    });
    const built = within(screen.getByTestId("own-built")).getAllByRole("listitem");
    expect(built).toHaveLength(studio.built.length);
    for (const item of built) expect(within(item).getByRole("link")).toBeInTheDocument();
    for (const image of screen.getAllByRole("img")) expect(image.getAttribute("alt")!.length).toBeGreaterThan(20);
    expect(container.innerHTML).not.toMatch(DRAFT);
  });

  it("a draft has no page, no structured data and no sitemap entry", async () => {
    on();
    for (const locale of locales) for (const draft of drafts) await expect(story(locale, draft.slug)).rejects.toThrow("404");
    const { generateMetadata } = await import("@/app/[locale]/proekti/[slug]/page");
    for (const draft of drafts) expect(await generateMetadata(params("bg", draft.slug))).toEqual({});
    const urls = await sitemapUrls();
    for (const path of ["/bg/proekti", "/en/case-studies", "/bg/proekti/ai-commerce-studio", "/en/case-studies/ai-commerce-studio"]) expect(urls).toContain(`${path}"`);
    expect(urls).not.toMatch(DRAFT);
    expect(JSON.stringify(ownProjectJsonLd(publishedProjects()[0], "bg"))).not.toMatch(DRAFT);
  });

  it("the language switch keeps a published story and sends an unknown one to the homepage", () => {
    const slugs = { services: [], articles: [], topics: [] } as never;
    expect(alternateLocalePath("/bg/proekti/ai-commerce-studio", "", "en", slugs)).toBe("/en/case-studies/ai-commerce-studio");
    for (const draft of drafts) expect(alternateLocalePath(`/bg/proekti/${draft.slug}`, "", "en", slugs)).toBe("/en");
  });
});

describe("drafts and the browser", () => {
  it("no client component imports the stories, and no other file names a draft", () => {
    const root = resolve(__dirname, "..");
    const files = readdirSync(root, { recursive: true, encoding: "utf-8" }).filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file));
    expect(files.length).toBeGreaterThan(100);
    for (const file of files) {
      const source = readFileSync(join(root, file), "utf-8");
      if (/^["']use client["']/m.test(source)) expect(source, file).not.toMatch(/(content|lib)\/own-projects"/);
      if (!file.replaceAll("\\", "/").endsWith("content/own-projects.ts")) expect(source, file).not.toMatch(DRAFT);
    }
  });
});
