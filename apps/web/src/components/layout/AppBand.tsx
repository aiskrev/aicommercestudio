import { encode } from "uqr";

import { Icon, type IconName } from "@/components/ui/Icon";
import { ButtonLink } from "@/components/ui/primitives";
import { getContent } from "@/content";
import { type Locale, localizePath } from "@/i18n/config";
import { mobileRelease } from "@/lib/mobile-release";
import { routes } from "@/lib/routes";
import { absoluteUrl } from "@/lib/site";

/**
 * Where to get the phone app, at the end of every page (Footer). The buttons and the QR codes open the app page, which has
 * the current file and the installation steps, so a printed or photographed code stays valid after a new version.
 * No App Store or Google Play badges: the app is in neither store, and their rules allow the badges only for apps that are.
 */
export function AppBand({ locale }: { locale: Locale }) {
  if (!mobileRelease) return null;
  const { band } = getContent(locale).appPage;
  const page = localizePath(locale, routes.app);
  const platforms: { key: "android" | "iphone"; icon: IconName }[] = [
    { key: "android", icon: "download" },
    { key: "iphone", icon: "arrowRight" },
  ];

  return (
    <section aria-labelledby="app-band-title" data-testid="app-band">
      <h2 id="app-band-title" className="t-h3-lg text-fg">
        {band.title}
      </h2>
      <p className="mt-2 hidden max-w-2xl text-fg-muted sm:block">{band.lead}</p>
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        {platforms.map(({ key, icon }) => {
          const text = band[key];
          const target = `${page}#${key}-title`;
          return (
            <div key={key} className="card flex min-w-0 items-center gap-6 p-5 sm:p-6">
              {/* A phone cannot scan its own screen: there the button does the work. */}
              <QrCode value={absoluteUrl(target)} label={text.qr} className="hidden h-32 w-32 shrink-0 sm:block" />
              <div className="min-w-0">
                <h3 className="flex items-center gap-2 font-semibold text-fg">
                  <Icon name="smartphone" className="h-5 w-5 shrink-0 text-brand" />
                  {text.title}
                </h3>
                <p className="mt-2 text-body-sm text-fg-muted">{text.text}</p>
                <ButtonLink href={target} variant={key === "android" ? "primary" : "secondary"} icon={icon} className="mt-4">
                  {text.button}
                </ButtonLink>
              </div>
            </div>
          );
        })}
      </div>
    </section>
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
