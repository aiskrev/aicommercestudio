import { renderToStaticMarkup } from "react-dom/server";
import { encode } from "uqr";
import { afterEach, describe, expect, it, vi } from "vitest";

import { getContent } from "@/content";
import { getDictionary } from "@/i18n";
import { locales, localizePath } from "@/i18n/config";
import { routes } from "@/lib/routes";
import { absoluteUrl } from "@/lib/site";

const release = {
  version: "0.1.0",
  url: "https://github.com/aiskrev/aicommercestudio/releases/download/app-v0.1.0/aics-0.1.0.apk",
  bytes: 60_848_984,
  sha256: "a".repeat(64),
  certificateSha256: "b".repeat(64),
  date: "2026-12-24",
};

/** The footer of every public page, as if the given record were in lib/mobile-release.json. */
async function footer(value: unknown, locale: (typeof locales)[number]) {
  vi.resetModules();
  vi.doMock("@/lib/mobile-release.json", () => ({ default: value }));
  const { Footer } = await import("@/components/layout/Footer");
  return renderToStaticMarkup(<Footer locale={locale} dict={getDictionary(locale)} />);
}

/** The path the band draws for an address. */
function drawn(value: string) {
  return encode(value, { ecc: "M", border: 4 })
    .data.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : "")))
    .join("");
}

afterEach(() => {
  vi.doUnmock("@/lib/mobile-release.json");
  vi.resetModules();
});

describe("app band at the end of every page", () => {
  it.each(locales)("downloads the file for Android and opens the instructions for iPhone, by button and by QR code (%s)", async (locale) => {
    const html = await footer(release, locale);
    const { band } = getContent(locale).appPage;
    const page = localizePath(locale, routes.app);
    const expected = [
      { key: "android", target: release.url, code: "/android.apk" },
      { key: "iphone", target: `${page}#iphone-title`, code: `${page}#iphone-title` },
    ] as const;
    expect(html).toContain(`href="${page}#android-title"`); // the installation steps
    for (const { key, target, code } of expected) {
      expect(html).toContain(`href="${target}"`);
      const link = new DOMParser().parseFromString(html, "text/html").querySelector(`a[href="${target}"]`);
      expect(link?.textContent).toBe(band[key].button);
      expect(html).toContain(`aria-label="${band[key].qr}"`);
      expect(html).toContain(`d="${drawn(absoluteUrl(code))}"`);
    }
  });

  it("the address in the Android code leads to the published file, and is unknown without one", async () => {
    for (const [value, status, location] of [[release, 302, release.url], [null, 404, null]] as const) {
      vi.resetModules();
      vi.doMock("@/lib/mobile-release.json", () => ({ default: value }));
      const { GET } = await import("@/app/android.apk/route");
      const response = GET();
      expect(response.status).toBe(status);
      expect(response.headers.get("location")).toBe(location);
    }
  });

  it("promises no store the app is not in", async () => {
    const html = await footer(release, "bg");
    const hosts = [...html.matchAll(/href="(https?:[^"]+)"/g)].map((match) => new URL(match[1]).hostname);
    for (const store of ["play.google.com", "apps.apple.com", "itunes.apple.com"]) expect(hosts).not.toContain(store);
  });

  it("is absent while no file is published", async () => {
    expect(await footer(null, "bg")).not.toContain("app-band");
  });
});
