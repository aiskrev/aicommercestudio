import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import manifest from "@/app/manifest";
import { getContent } from "@/content";
import { locales, localizePath } from "@/i18n/config";
import { parseMobileRelease } from "@/lib/mobile-release";
import { routes } from "@/lib/routes";

const release = {
  version: "0.1.0",
  url: "https://github.com/aiskrev/aicommercestudio/releases/download/app-v0.1.0/aics-0.1.0.apk",
  bytes: 63_400_000,
  sha256: "a".repeat(64),
  certificateSha256: "b".repeat(64),
  date: "2026-12-24",
};

afterEach(() => {
  vi.doUnmock("@/lib/mobile-release.json");
  vi.resetModules();
});

/** Loads the site modules as if the given record were in lib/mobile-release.json. */
async function withRelease(value: unknown) {
  vi.resetModules();
  vi.doMock("@/lib/mobile-release.json", () => ({ default: value }));
  const [page, sitemap, search] = await Promise.all([import("@/app/[locale]/prilozhenie/page"), import("@/app/sitemap"), import("@/lib/search-index")]);
  return {
    render: async (locale: string) => renderToStaticMarkup(await page.default({ params: Promise.resolve({ locale }), searchParams: Promise.resolve({}) } as never)),
    paths: (await sitemap.default()).map((entry) => new URL(entry.url).pathname),
    search: async (locale: "bg" | "en") => (await search.buildSearchIndex(locale)).map((entry) => entry.url),
  };
}

describe("mobile release record", () => {
  it("accepts a complete record and no record", () => {
    expect(parseMobileRelease(null)).toBeNull();
    expect(parseMobileRelease(release)).toEqual(release);
  });

  it.each([
    ["another site", { url: "https://example.com/aics.apk" }],
    ["another repository", { url: "https://github.com/someone/else/releases/download/v1/aics.apk" }],
    ["an unsigned file", { url: release.url.replace("aics-0.1.0", "aics-0.1.0-unsigned") }],
    ["a preview file", { url: release.url.replace("aics-0.1.0", "aics-preview-0.1.0") }],
    ["a missing checksum", { sha256: "" }],
    ["a missing certificate", { certificateSha256: "" }],
    ["no size", { bytes: 0 }],
  ])("rejects %s", (_, change) => {
    expect(() => parseMobileRelease({ ...release, ...change })).toThrow();
  });
});

describe("app page", () => {
  it.each(locales)("offers the published file with its version, size and checksums (%s)", async (locale) => {
    const site = await withRelease(release);
    const html = await site.render(locale);
    const { appPage } = getContent(locale);
    expect(html).toContain(`href="${release.url}"`);
    expect(html).toContain("63 MB");
    for (const text of [release.version, release.sha256, release.certificateSha256, appPage.android.download, ...appPage.android.steps, ...appPage.android.notes, ...appPage.iphone.steps]) {
      expect(html).toContain(text);
    }
    expect(html).toContain(`href="${localizePath(locale, routes.privacy)}"`);
    expect(site.paths).toContain(localizePath(locale, routes.app));
    expect(await site.search(locale)).toContain(localizePath(locale, routes.app));
  });

  it("does not exist, and is not listed anywhere, without a published file", async () => {
    const site = await withRelease(null);
    await expect(site.render("bg")).rejects.toThrow();
    for (const locale of locales) {
      expect(site.paths).not.toContain(localizePath(locale, routes.app));
      expect(await site.search(locale)).not.toContain(localizePath(locale, routes.app));
    }
  });

  it("has a readable address in both languages", () => {
    expect(localizePath("bg", routes.app)).toBe("/bg/prilozhenie");
    expect(localizePath("en", routes.app)).toBe("/en/app");
  });
});

describe("home screen manifest", () => {
  it("opens the site full screen and names icons that exist", () => {
    const value = manifest();
    expect(value.display).toBe("standalone");
    expect(value.icons?.map((icon) => icon.sizes)).toEqual(["192x192", "512x512"]);
    expect(existsSync(resolve(__dirname, "../app/icon.png"))).toBe(true);
    expect(existsSync(resolve(__dirname, "../../public/app-icon-512.png"))).toBe(true);
  });
});
