import type { MetadataRoute } from "next";

import {
  articleRoutePaths,
  domainRoutePaths,
  getContent,
  isIndexableCategory,
  serviceRoutePaths,
  topicRoutePaths,
} from "@/content";
import { type Locale, localeMeta, localizePath, locales } from "@/i18n/config";
import { AGENT_SLUGS, LIBRARY_KEYS } from "@/lib/agent-library";
import { PATTERN_KEYS, PATTERN_SLUGS, SCENARIO_KEYS, SCENARIO_SLUGS } from "@/lib/reference";
import { DEMO_KEYS, DEMO_SLUGS } from "@/lib/demo-slugs";
import { WORKSHOP_KEYS, WORKSHOP_SLUGS } from "@/lib/workshops";
import { getCatalogue } from "@/lib/catalogue";
import { isDomainPublished } from "@/lib/domains";
import { routes } from "@/lib/routes";
import { isToolAvailable, toolByKey, TOOLS } from "@/lib/tools";
import { type LocalizedPaths, samePathEverywhere } from "@/lib/seo";
import { projectConfiguratorEnabled } from "@/lib/configurator-flag";
import { mobileRelease } from "@/lib/mobile-release";
import { absoluteUrl } from "@/lib/site";
import { publishedProjects } from "@/lib/own-projects";
import { siteFlags } from "@/lib/site-flags";

/**
 * Built on every request: the switches of the optional pages are known only at run time, and a stored copy would list pages
 * that are off, or miss pages that are on. The catalogue behind it stays cached (lib/catalogue.ts).
 */
export const dynamic = "force-dynamic";

/** Date of the last substantive content revision of the static pages. */
export const CONTENT_REVISED = "2026-11-12";

type Freq = "weekly" | "monthly" | "yearly";

const STATIC_PATHS: { path: string; priority: number; changeFrequency: Freq; legal?: "cookies" | "subscription" | "other" }[] = [
  { path: routes.home, priority: 1, changeFrequency: "weekly" },
  { path: routes.services, priority: 0.9, changeFrequency: "monthly" },
  { path: routes.websites, priority: 0.9, changeFrequency: "monthly" },
  { path: routes.ecommerce, priority: 0.9, changeFrequency: "monthly" },
  { path: routes.aiSolutions, priority: 0.8, changeFrequency: "monthly" },
  { path: routes.tools, priority: 0.7, changeFrequency: "monthly" },
  { path: routes.carePlans, priority: 0.7, changeFrequency: "monthly" },
  { path: routes.projectPackages, priority: 0.8, changeFrequency: "monthly" },
  { path: routes.pricing, priority: 0.8, changeFrequency: "monthly" },
  { path: routes.demoCentre, priority: 0.7, changeFrequency: "monthly" },
  { path: routes.advisor, priority: 0.8, changeFrequency: "monthly" },
  { path: routes.industries, priority: 0.6, changeFrequency: "monthly" },
  { path: routes.process, priority: 0.5, changeFrequency: "monthly" },
  ...(mobileRelease ? [{ path: routes.app, priority: 0.6, changeFrequency: "monthly" as const }] : []),
  { path: routes.about, priority: 0.5, changeFrequency: "monthly" },
  { path: routes.founder, priority: 0.5, changeFrequency: "monthly" },
  { path: routes.contact, priority: 0.8, changeFrequency: "yearly" },
  { path: routes.insights, priority: 0.7, changeFrequency: "weekly" },
  { path: routes.privacy, priority: 0.2, changeFrequency: "yearly", legal: "other" },
  { path: routes.cookies, priority: 0.2, changeFrequency: "yearly", legal: "cookies" },
  { path: routes.terms, priority: 0.2, changeFrequency: "yearly", legal: "other" },
  { path: routes.subscriptionTerms, priority: 0.2, changeFrequency: "yearly", legal: "subscription" },
  { path: routes.withdrawalInfo, priority: 0.2, changeFrequency: "yearly", legal: "other" },
];

function alternates(paths: LocalizedPaths, availableIn: readonly Locale[] = locales) {
  return {
    languages: Object.fromEntries(
      availableIn.map((locale) => [localeMeta[locale].htmlLang, absoluteUrl(localizePath(locale, paths[locale]))]),
    ),
  };
}

/**
 * Only real, indexable URLs are listed — one entry per locale, each with reciprocal hreflang
 * alternates. Draft legal pages and thin topic pages are `noindex` and therefore omitted.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const catalogueOnly = Object.fromEntries(
    await Promise.all(
      locales.map(async (locale) => [locale, (await getCatalogue(locale)).entries.filter((entry) => entry.origin === "catalogue")] as const),
    ),
  );
  return locales.flatMap((locale) => {
    const { services, domains, articles, editorialCategories, caseStudies, legal } = getContent(locale);
    const url = (path: string) => absoluteUrl(localizePath(locale, path));
    return [
      ...STATIC_PATHS.filter((entry) => !(entry.legal && { cookies: legal.cookiesDraft, subscription: legal.subscriptionDraft, other: legal.isDraft }[entry.legal])).map((entry) => ({
        url: url(entry.path),
        lastModified: CONTENT_REVISED,
        changeFrequency: entry.changeFrequency,
        priority: entry.priority,
        alternates: alternates(samePathEverywhere(entry.path)),
      })),
      // The project configurator is listed only while it is switched on (its page is a 404 otherwise).
      ...(projectConfiguratorEnabled()
        ? [
            {
              url: url(routes.configurator),
              lastModified: CONTENT_REVISED,
              changeFrequency: "monthly" as const,
              priority: 0.8,
              alternates: alternates(samePathEverywhere(routes.configurator)),
            },
          ]
        : []),
      // The demonstrations with branches: listed only while their page exists.
      ...(siteFlags().demoFlows
        ? [
            {
              url: url(routes.demoFlows),
              lastModified: CONTENT_REVISED,
              changeFrequency: "monthly" as const,
              priority: 0.5,
              alternates: alternates(samePathEverywhere(routes.demoFlows)),
            },
          ]
        : []),
      // The studio's own projects: only published stories, only while they are switched on.
      ...(publishedProjects().length > 0 ? [routes.caseStudies, ...publishedProjects().map((project) => routes.caseStudy(project.slug))] : []).map((path) => ({
        url: url(path),
        lastModified: CONTENT_REVISED,
        changeFrequency: "monthly" as const,
        priority: 0.6,
        alternates: alternates(samePathEverywhere(path)),
      })),
      // Tool pages under /instrumenti that are available (implemented + flag on).
      ...TOOLS.filter(isToolAvailable)
        .filter((tool) => tool.path.startsWith(`${routes.tools}/`))
        .map((tool) => ({
          url: url(tool.path),
          lastModified: CONTENT_REVISED,
          changeFrequency: "monthly" as const,
          priority: 0.7,
          alternates: alternates(samePathEverywhere(tool.path)),
        })),
      // Agent library: index and one static page per agent role.
      ...(isToolAvailable(toolByKey("agents"))
        ? [routes.agentLibrary, ...LIBRARY_KEYS.map((key) => routes.agent(AGENT_SLUGS[key].bg))].map((path) => ({
            url: url(path),
            lastModified: CONTENT_REVISED,
            changeFrequency: "monthly" as const,
            priority: path === routes.agentLibrary ? 0.7 : 0.6,
            alternates: alternates(samePathEverywhere(path)),
          }))
        : []),
      // Workshops, reference scenarios and integration patterns: indexes and one static page each.
      ...[
        ...DEMO_KEYS.map((key) => routes.demoScenario(DEMO_SLUGS[key].bg)),
        routes.workshops,
        ...WORKSHOP_KEYS.map((key) => routes.workshop(WORKSHOP_SLUGS[key].bg)),
        routes.scenarios,
        ...SCENARIO_KEYS.map((key) => routes.scenario(SCENARIO_SLUGS[key].bg)),
        routes.patterns,
        ...PATTERN_KEYS.map((key) => routes.pattern(PATTERN_SLUGS[key].bg)),
      ].map((path) => ({
        url: url(path),
        lastModified: CONTENT_REVISED,
        changeFrequency: "monthly" as const,
        priority: path === routes.workshops ? 0.7 : path === routes.scenarios || path === routes.patterns ? 0.6 : 0.5,
        alternates: alternates(samePathEverywhere(path)),
      })),
      ...services.map((service) => ({
        url: url(routes.service(service.slug)),
        lastModified: CONTENT_REVISED,
        changeFrequency: "monthly" as const,
        priority: 0.9,
        alternates: alternates(serviceRoutePaths(service.key)),
      })),
      // Domain hubs share the /uslugi namespace; only published hubs are listed.
      ...domains
        .filter((domain) => isDomainPublished(domain.key))
        .map((domain) => ({
          url: url(routes.service(domain.slug)),
          lastModified: CONTENT_REVISED,
          changeFrequency: "monthly" as const,
          priority: 0.8,
          alternates: alternates(domainRoutePaths(domain.key)),
        })),
      // Assessments, workshops and services that exist only in the published catalogue.
      ...catalogueOnly[locale].map((entry) => ({
        url: url(routes.service(entry.slug)),
        changeFrequency: "monthly" as const,
        priority: 0.7,
        alternates: alternates({ bg: routes.service(entry.alternateSlugs.bg), en: routes.service(entry.alternateSlugs.en) }),
      })),
      ...articles.map((article) => {
        const { paths, availableIn } = articleRoutePaths(article.key);
        return {
          url: url(routes.article(article.slug)),
          lastModified: article.updatedAt,
          changeFrequency: "yearly" as const,
          priority: 0.6,
          alternates: alternates(paths, availableIn),
        };
      }),
      ...editorialCategories
        .filter((category) => isIndexableCategory(locale, category.key))
        .map((category) => ({
          url: url(routes.insightsCategory(category.slug)),
          lastModified: CONTENT_REVISED,
          changeFrequency: "monthly" as const,
          priority: 0.4,
          alternates: alternates(topicRoutePaths(category.key)),
        })),
      ...caseStudies.map((study) => ({
        url: url(routes.caseStudy(study.slug)),
        lastModified: study.publishedAt,
        changeFrequency: "yearly" as const,
        priority: 0.7,
      })),
    ];
  });
}
