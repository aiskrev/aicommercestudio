import { encode } from "uqr";

import { getContent } from "@/content";
import { type Locale, localizePath } from "@/i18n/config";
import { androidFilePath, mobileRelease } from "@/lib/mobile-release";
import { routes } from "@/lib/routes";
import { absoluteUrl } from "@/lib/site";

/**
 * Where to get the phone app, at the end of every page (Footer). For Android the button and the QR code
 * download the file; for iPhone, where there is nothing to download, they open the instructions on the app page. The addresses
 * in the codes last, so a printed or photographed code stays valid after a new version.
 * The buttons have the size and shape people know from the stores, with our own words and icons. No App Store or Google Play
 * badges: the app is in neither store, and their rules allow the badges only for apps that are.
 */
export function AppBand({ locale }: { locale: Locale }) {
  if (!mobileRelease) return null;
  const { band, android } = getContent(locale).appPage;
  const page = localizePath(locale, routes.app);
  const platforms = [
    { key: "android", href: mobileRelease.url, code: androidFilePath },
    { key: "iphone", href: `${page}#iphone-title`, code: `${page}#iphone-title` },
  ] as const;

  return (
    <section aria-labelledby="app-band-title" data-testid="app-band">
      <h2 id="app-band-title" className="t-h3-lg text-fg">
        {band.title}
      </h2>
      <p className="mt-2 hidden max-w-2xl text-fg-muted sm:block">{band.lead}</p>
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        {platforms.map(({ key, href, code }) => {
          const text = band[key];
          return (
            <div key={key} className="card flex min-w-0 items-center gap-6 p-5 sm:p-6">
              {/* A phone cannot scan its own screen: there the button does the work. */}
              <QrCode value={absoluteUrl(code)} label={text.qr} className="hidden h-40 w-40 shrink-0 sm:block" />
              <div className="min-w-0">
                <h3 className="font-semibold text-fg">{text.title}</h3>
                <p className="mt-2 text-body-sm text-fg-muted">{text.text}</p>
                <BadgeLink href={href} label={text.button} platform={key} />
                {key === "android" && (
                  <a href={`${page}#android-title`} className="mt-3 block w-fit text-body-sm text-brand">
                    {android.stepsTitle}
                  </a>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** "Свалете за Android" on two lines, the platform large. The accessible name stays the whole label.
 * A plain link: next/link does nothing when the address, with its #section, is already the current one. */
function BadgeLink({ href, label, platform }: { href: string; label: string; platform: "android" | "iphone" }) {
  const split = label.lastIndexOf(" ");
  return (
    <a
      href={href}
      className="mt-4 inline-flex min-h-14 items-center gap-3.5 rounded-xl border-2 border-fg-muted bg-surface-deep py-2 pl-4 pr-6 text-fg transition-colors hover:border-fg hover:bg-surface-2"
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className={`h-9 w-9 shrink-0 ${platform === "android" ? "text-success" : "text-brand-soft"}`}
      >
        <path d="M13 21H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v7M11 5.5h2" />
        <path d={platform === "android" ? "M18.5 15.5v6M15.5 18.8l3 3 3-3" : "M18.5 15.5v6M15.5 18.5h6"} />
      </svg>
      <span>
        <span className="block text-xs leading-tight">{label.slice(0, split)} </span>
        <span className="block text-2xl font-semibold leading-tight">{label.slice(split + 1)}</span>
      </span>
    </a>
  );
}

/** Drawn on the server as one SVG path: nothing is loaded and nothing is sent anywhere. Dark on light, to scan well. */
function QrCode({ value, label, className }: { value: string; label: string; className: string }) {
  const qr = encode(value, { ecc: "M", border: 4 });
  const path = qr.data.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : ""))).join("");
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${qr.size} ${qr.size}`} shapeRendering="crispEdges" className={`rounded-lg ${className}`}>
      <rect width={qr.size} height={qr.size} className="fill-fg" />
      <path d={path} className="fill-ink-950" />
    </svg>
  );
}
