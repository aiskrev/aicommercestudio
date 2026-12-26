"use client";

import { OtherWays } from "@/components/configurator/OtherWays";
import { Container } from "@/components/ui/primitives";
import { configurator as bg } from "@/content/bg/configurator";
import { configurator as en } from "@/content/en/configurator";
import { defaultLocale, localizePath, splitLocale } from "@/i18n/config";
import { routes } from "@/lib/routes";
import { site } from "@/lib/site";
import { usePublicPathname } from "@/lib/use-public-pathname";

/** The configurator is switched off: still a 404, with the public pages that answer the same questions. */
export default function ConfiguratorNotFound() {
  const locale = splitLocale(usePublicPathname())?.locale ?? defaultLocale;
  const t = (locale === "en" ? en : bg).explain;
  const href = (path: string) => localizePath(locale, path);
  return (
    <Container className="grid min-h-[60vh] content-center gap-8 py-24">
      {/* React 19 moves this into <head>: a not-found boundary cannot export metadata (audit FS-09). */}
      <title>{`${t.closed.title} | ${site.name}`}</title>
      <div>
        <h1 className="t-h1">{t.closed.title}</h1>
        <p className="mt-3 max-w-2xl text-fg-muted">{t.closed.lead}</p>
      </div>
      <OtherWays texts={t.ways} heading="h2" links={{ packages: href(routes.projectPackages), pricing: href(routes.pricing), enquiry: href(routes.contact) }} />
    </Container>
  );
}
