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
  it.each(locales)("has a button and a QR code to the same place for Android and iPhone (%s)", async (locale) => {
    const html = await footer(release, locale);
    const { band } = getContent(locale).appPage;
    for (const key of ["android", "iphone"] as const) {
      const target = `${localizePath(locale, routes.app)}#${key}-title`;
      expect(html).toContain(`href="${target}"`);
      const link = new DOMParser().parseFromString(html, "text/html").querySelector(`a[href="${target}"]`);
      expect(link?.textContent).toBe(band[key].button);
      expect(html).toContain(`aria-label="${band[key].qr}"`);
      expect(html).toContain(`d="${drawn(absoluteUrl(target))}"`);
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
