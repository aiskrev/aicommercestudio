import "../globals.css";

import type { Metadata, Viewport } from "next";

import { fontVariables } from "@/lib/fonts";
import { SiteTracker } from "@/components/analytics/SiteTracker";
import { CookieNotice } from "@/components/layout/CookieNotice";
import { Footer } from "@/components/layout/Footer";
import { StickyQuoteBar } from "@/components/editorial/StickyQuoteBar";
import { Header } from "@/components/layout/Header";
import { MotionRuntime } from "@/components/motion/MotionRuntime";
import { JsonLd } from "@/components/seo/JsonLd";
import { buildSlugMap, getContent } from "@/content";
import { localeMeta, localizePath, locales } from "@/i18n/config";
import { getDictionary } from "@/i18n";
import { projectConfiguratorEnabled } from "@/lib/configurator-flag";
import { resolveLocale } from "@/lib/params";
import { routes } from "@/lib/routes";
import { organizationJsonLd, websiteJsonLd } from "@/lib/seo";
import { SwitchesProvider } from "@/lib/server-switches";
import { site } from "@/lib/site";
import { siteFlags } from "@/lib/site-flags";
import { buildNavigation } from "@/lib/site-nav";


export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export const metadata: Metadata = {
  metadataBase: new URL(site.url),
  title: { default: site.name, template: `%s | ${site.name}` },
  applicationName: site.name,
  formatDetection: { telephone: false, email: false, address: false },
  appleWebApp: { capable: true, title: "A.I. Commerce", statusBarStyle: "black" },
};

export const viewport: Viewport = {
  themeColor: "#06101d",
  colorScheme: "dark",
};

export default async function LocaleLayout({ children, params }: LayoutProps<"/[locale]">) {
  const locale = await resolveLocale(params);
  const dict = getDictionary(locale);
  const href = (path: string) => localizePath(locale, path);

  const navigation = buildNavigation(locale, dict);

  return (
    <html lang={localeMeta[locale].htmlLang} className={fontVariables}>
      <body className="flex min-h-dvh flex-col">
        <a
          href="#main"
          className="sr-only z-[100] rounded-full bg-brand px-5 py-2.5 font-semibold text-ink-950 focus:not-sr-only focus:fixed focus:left-4 focus:top-3"
        >
          {dict.skipToContent}
        </a>
        <Header
          homeHref={href(routes.home)}
          menus={navigation.menus}
          cta={navigation.cta}
          quick={navigation.quick}
          locale={locale}
          slugs={buildSlugMap()}
          searchLabels={dict.search}
          languageLabels={dict.language}
          account={{
            signIn: { href: href(routes.accountSignIn), label: dict.accountEntry.signIn },
            register: { href: href(routes.accountRegister), label: dict.accountEntry.createAccount },
          }}
          labels={{
            nav: dict.nav.label,
            openMenu: dict.nav.openMenu,
            closeMenu: dict.nav.closeMenu,
            overview: getContent(locale).v5.nav.overview,
          }}
        />
        {/* Velora scroll progress: CSS scroll-driven, decorative; hidden without support and with reduced motion. */}
        <div className="vl-scroll-progress" aria-hidden="true" />
        <main id="main" className="flex-1">
          <SwitchesProvider flags={siteFlags()} configurator={projectConfiguratorEnabled()}>{children}</SwitchesProvider>
        </main>
        <Footer locale={locale} dict={dict} />
        <CookieNotice labels={dict.cookieNotice} href={href(routes.cookies)} />
        <SiteTracker locale={locale} />
        <MotionRuntime />
        <StickyQuoteBar
          href={href(`${routes.contact}?tip=oferta`)}
          label={dict.quoteBar.label}
          hint={dict.quoteBar.hint}
          dismissLabel={dict.quoteBar.dismiss}
          hiddenOn={[href(routes.contact)]}
        />
        <JsonLd data={[organizationJsonLd(locale), websiteJsonLd(locale)]} />
      </body>
    </html>
  );
}
