import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { renderToStaticMarkup } from "react-dom/server";
import { encode } from "uqr";
import { afterEach, describe, expect, it, vi } from "vitest";

import manifest from "@/app/manifest";
import { AppBand } from "@/components/layout/AppBand";
import { getContent } from "@/content";
import { locales, localizePath } from "@/i18n/config";
import { androidFilePath, mobileRelease, parseMobileRelease } from "@/lib/mobile-release";
import { routes } from "@/lib/routes";
import { absoluteUrl } from "@/lib/site";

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
    // A wrong #section leaves the visitor at the top: there is a person to ask.
    expect(html).toContain(`href="${localizePath(locale, routes.contact)}"`);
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

/** The record that is in the repository now, not an example. apps/mobile/scripts/release-record.test.mjs compares it with the signed file. */
describe.skipIf(!mobileRelease)("the published release", () => {
  const { version, url, bytes, sha256, certificateSha256 } = mobileRelease ?? release;

  it("names one version in the tag and in the file", () => {
    expect(url.split("/").slice(-2)).toEqual([`app-v${version}`, `aics-${version}.apk`]);
  });

  it.each(locales)("is what the page shows (%s)", async (locale) => {
    vi.resetModules();
    const { default: Page } = await import("@/app/[locale]/prilozhenie/page");
    const html = renderToStaticMarkup(await Page({ params: Promise.resolve({ locale }), searchParams: Promise.resolve({}) } as never));
    for (const text of [`href="${url}"`, `>${version}<`, `${Math.round(bytes / 1_000_000)} MB`, sha256, certificateSha256]) expect(html).toContain(text);
  });

  it.each(locales)("has QR codes with two fixed public addresses and nothing about the visitor (%s)", (locale) => {
    const codes = [absoluteUrl(androidFilePath), absoluteUrl(`${localizePath(locale, routes.app)}#iphone-title`)];
    const drawn = [...renderToStaticMarkup(<AppBand locale={locale} />).matchAll(/<path d="([^"]+)" class="fill-ink-950"/g)].map((match) => match[1]);
    expect(drawn).toEqual(codes.map((code) => encode(code, { ecc: "M", border: 4 }).data.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ""))).join("")));
    for (const code of codes) {
      const { origin, search, username, password } = new URL(code);
      expect({ origin, search, username, password }).toEqual({ origin: new URL(absoluteUrl("/")).origin, search: "", username: "", password: "" });
    }
  });

  it.each(locales)("tells iPhone users about a home screen icon, not an app to download (%s)", (locale) => {
    const { band, iphone } = getContent(locale).appPage;
    const says = (text: string, bg: RegExp, en: RegExp) => expect(text).toMatch(locale === "bg" ? bg : en);
    says(iphone.lead, /няма отделно приложение/, /no separate app/i);
    says(iphone.lead, /изисква интернет/, /internet/i);
    says(iphone.steps.join(" "), /Safari.*начал(?:ен|ния) екран/, /Safari.*Home Screen/);
    says(band.iphone.text, /Не се сваля нищо/, /nothing to download|download nothing|no download/i);
    expect(`${iphone.lead} ${iphone.steps.join(" ")}`).not.toMatch(/App Store|TestFlight/i);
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
