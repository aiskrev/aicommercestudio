import { advisor } from "@/content/bg/advisor";
import { aiManaged } from "@/content/bg/ai-managed";
import { appPage } from "@/content/bg/app-page";
import { articles, insightsPage } from "@/content/bg/articles";
import { domains } from "@/content/bg/domains";
import { editorialCategories, publishableCaseStudies } from "@/content/bg/editorial";
import { founder } from "@/content/bg/founder";
import { home } from "@/content/bg/home";
import {
  cookiePolicy,
  COOKIE_POLICY_IS_DRAFT,
  LEGAL_TEXTS_ARE_DRAFTS,
  legalDraftNotice,
  privacyPolicy,
  SUBSCRIPTION_TERMS_ARE_DRAFT,
  subscriptionTerms,
  subscriptionTermsDraftNotice,
  termsOfUse,
  withdrawalInfo,
} from "@/content/bg/legal";
import { about, aiSolutions, industries, processPage, servicesPage, toolsPage } from "@/content/bg/pages";
import { keywordMap } from "@/content/bg/seo";
import { carePlans, demoCentre } from "@/content/bg/offer-pages";
import { configurator } from "@/content/bg/configurator";
import { pricingPage } from "@/content/bg/pricing-page";
import { projectPackages } from "@/content/bg/project-packages";
import { quotation } from "@/content/bg/quotation";
import { quoteBasket } from "@/content/bg/quote-basket";
import { coreServices, services } from "@/content/bg/services";
import { readinessTool } from "@/content/bg/tool-readiness";
import { agentLibrary } from "@/content/bg/agent-library";
import { reference } from "@/content/bg/reference";
import { workshops } from "@/content/bg/workshops";
import { finderTool } from "@/content/bg/tool-finder";
import { roiTool } from "@/content/bg/tool-roi";
import { engineeringTool } from "@/content/bg/tool-engineering";
import { solutionTool } from "@/content/bg/tool-solution";
import { teamTool } from "@/content/bg/tool-team";
import { tools } from "@/content/bg/tools";
import { v5 } from "@/content/bg/v5";
import { v5 as enV5 } from "@/content/en/v5";
import { advisor as enAdvisor } from "@/content/en/advisor";
import { aiManaged as enAiManaged } from "@/content/en/ai-managed";
import { articles as enArticles, insightsPage as enInsightsPage } from "@/content/en/articles";
import { domains as enDomains } from "@/content/en/domains";
import { editorialCategories as enEditorialCategories } from "@/content/en/editorial";
import { founder as enFounder } from "@/content/en/founder";
import { home as enHome } from "@/content/en/home";
import {
  cookiePolicy as enCookiePolicy,
  legalDraftNotice as enLegalDraftNotice,
  privacyPolicy as enPrivacyPolicy,
  subscriptionTerms as enSubscriptionTerms,
  subscriptionTermsDraftNotice as enSubscriptionTermsDraftNotice,
  termsOfUse as enTermsOfUse,
  withdrawalInfo as enWithdrawalInfo,
} from "@/content/en/legal";
import {
  about as enAbout,
  aiSolutions as enAiSolutions,
  industries as enIndustries,
  processPage as enProcessPage,
  servicesPage as enServicesPage,
  toolsPage as enToolsPage,
} from "@/content/en/pages";
import { appPage as enAppPage } from "@/content/en/app-page";
import { keywordMap as enKeywordMap } from "@/content/en/seo";
import { carePlans as enCarePlans, demoCentre as enDemoCentre } from "@/content/en/offer-pages";
import { configurator as enConfigurator } from "@/content/en/configurator";
import { pricingPage as enPricingPage } from "@/content/en/pricing-page";
import { projectPackages as enProjectPackages } from "@/content/en/project-packages";
import { quotation as enQuotation } from "@/content/en/quotation";
import { quoteBasket as enQuoteBasket } from "@/content/en/quote-basket";
import { coreServices as enCoreServices, services as enServices } from "@/content/en/services";
import { readinessTool as enReadinessTool } from "@/content/en/tool-readiness";
import { agentLibrary as enAgentLibrary } from "@/content/en/agent-library";
import { reference as enReference } from "@/content/en/reference";
import { workshops as enWorkshops } from "@/content/en/workshops";
import { finderTool as enFinderTool } from "@/content/en/tool-finder";
import { roiTool as enRoiTool } from "@/content/en/tool-roi";
import { engineeringTool as enEngineeringTool } from "@/content/en/tool-engineering";
import { solutionTool as enSolutionTool } from "@/content/en/tool-solution";
import { teamTool as enTeamTool } from "@/content/en/tool-team";
import { tools as enTools } from "@/content/en/tools";
import type { ServiceKey } from "@/content/types";
import type { Locale, SlugMap } from "@/i18n/config";
import type { DomainKey } from "@/lib/domains";
import { routes } from "@/lib/routes";
import type { LocalizedPaths } from "@/lib/seo";

const bg = {
  home,
  v5,
  services,
  carePlans,
  projectPackages,
  pricingPage,
  configurator,
  quoteBasket,
  quotation,
  demoCentre,
  coreServices,
  domains,
  servicesPage,
  founder,
  industries,
  about,
  processPage,
  appPage,
  aiSolutions,
  aiManaged,
  advisor,
  tools,
  toolsPage,
  readinessTool,
  teamTool,
  roiTool,
  engineeringTool,
  finderTool,
  solutionTool,
  agentLibrary,
  reference,
  workshops,
  articles,
  insightsPage,
  editorialCategories,
  caseStudies: publishableCaseStudies(),
  keywordMap,
  legal: {
    privacyPolicy,
    cookiePolicy,
    termsOfUse,
    subscriptionTerms,
    withdrawalInfo,
    draftNotice: legalDraftNotice,
    isDraft: LEGAL_TEXTS_ARE_DRAFTS,
    cookiesDraft: COOKIE_POLICY_IS_DRAFT,
    subscriptionDraft: SUBSCRIPTION_TERMS_ARE_DRAFT,
    subscriptionDraftNotice: subscriptionTermsDraftNotice,
  },
};

export type SiteContent = typeof bg;

/** English content. Typed as `SiteContent`, so a missing section or field fails `tsc`. */
const en: SiteContent = {
  home: enHome,
  v5: enV5,
  services: enServices,
  carePlans: enCarePlans,
  projectPackages: enProjectPackages,
  pricingPage: enPricingPage,
  configurator: enConfigurator,
  quoteBasket: enQuoteBasket,
  quotation: enQuotation,
  demoCentre: enDemoCentre,
  coreServices: enCoreServices,
  domains: enDomains,
  servicesPage: enServicesPage,
  founder: enFounder,
  industries: enIndustries,
  about: enAbout,
  processPage: enProcessPage,
  appPage: enAppPage,
  aiSolutions: enAiSolutions,
  aiManaged: enAiManaged,
  advisor: enAdvisor,
  tools: enTools,
  toolsPage: enToolsPage,
  readinessTool: enReadinessTool,
  teamTool: enTeamTool,
  roiTool: enRoiTool,
  engineeringTool: enEngineeringTool,
  finderTool: enFinderTool,
  solutionTool: enSolutionTool,
  agentLibrary: enAgentLibrary,
  reference: enReference,
  workshops: enWorkshops,
  articles: enArticles,
  insightsPage: enInsightsPage,
  editorialCategories: enEditorialCategories,
  // Case studies are only published once real and approved — none exist in either language.
  caseStudies: publishableCaseStudies(),
  keywordMap: enKeywordMap,
  legal: {
    privacyPolicy: enPrivacyPolicy,
    cookiePolicy: enCookiePolicy,
    termsOfUse: enTermsOfUse,
    subscriptionTerms: enSubscriptionTerms,
    withdrawalInfo: enWithdrawalInfo,
    draftNotice: enLegalDraftNotice,
    isDraft: LEGAL_TEXTS_ARE_DRAFTS,
    cookiesDraft: COOKIE_POLICY_IS_DRAFT,
    subscriptionDraft: SUBSCRIPTION_TERMS_ARE_DRAFT,
    subscriptionDraftNotice: enSubscriptionTermsDraftNotice,
  },
};

const content: Record<Locale, SiteContent> = { bg, en };

export function getContent(locale: Locale): SiteContent {
  return content[locale];
}

export function findService(locale: Locale, slug: string) {
  return getContent(locale).services.find((s) => s.slug === slug);
}

export function serviceByKey(locale: Locale, key: ServiceKey) {
  const service = getContent(locale).services.find((s) => s.key === key);
  if (!service) throw new Error(`Unknown service key: ${key}`);
  return service;
}

/** Domain hub by its URL slug in this locale (domain and service slugs share the `/uslugi` namespace). */
export function findDomain(locale: Locale, slug: string) {
  return getContent(locale).domains.find((d) => d.slug === slug);
}

export function domainByKey(locale: Locale, key: DomainKey) {
  const domain = getContent(locale).domains.find((d) => d.key === key);
  if (!domain) throw new Error(`Unknown domain key: ${key}`);
  return domain;
}

/** Article by its URL slug in this locale (routing). */
export function findArticle(locale: Locale, slug: string) {
  return getContent(locale).articles.find((a) => a.slug === slug);
}

/** Article by its stable cross-locale key (references between content items). */
export function articleByKey(locale: Locale, key: string) {
  return getContent(locale).articles.find((a) => a.key === key);
}

/** Topic by its URL slug in this locale (routing). */
export function findCategory(locale: Locale, slug: string) {
  return getContent(locale).editorialCategories.find((c) => c.slug === slug);
}

/** Topic by its stable cross-locale key (as stored in `article.category`). */
export function categoryByKey(locale: Locale, key: string) {
  return getContent(locale).editorialCategories.find((c) => c.key === key);
}

export function articlesInCategory(locale: Locale, categoryKey: string) {
  return sortedArticles(locale).filter((a) => a.category === categoryKey);
}

/** Newest first (by publication date, then last update). */
export function sortedArticles(locale: Locale) {
  return [...getContent(locale).articles].sort(
    (a, b) => b.publishedAt.localeCompare(a.publishedAt) || b.updatedAt.localeCompare(a.updatedAt),
  );
}

/** Category pages with fewer articles than this are thin: noindex and kept out of the sitemap. */
export const MIN_ARTICLES_FOR_INDEXED_CATEGORY = 2;

export function isIndexableCategory(locale: Locale, categoryKey: string): boolean {
  return articlesInCategory(locale, categoryKey).length >= MIN_ARTICLES_FOR_INDEXED_CATEGORY;
}

/** Slug of the same page in another locale, or null when it does not exist there. */
export function translatedServiceSlug(from: Locale, to: Locale, slug: string): string | null {
  const service = findService(from, slug);
  return service ? serviceByKey(to, service.key).slug : null;
}

/** bg slug → en slug tables for the language switcher (built from the content of both locales). */
export function buildSlugMap(): SlugMap {
  const map: SlugMap = { services: {}, articles: {}, topics: {} };
  for (const service of getContent("bg").services) map.services[service.slug] = serviceByKey("en", service.key).slug;
  for (const domain of getContent("bg").domains) map.services[domain.slug] = domainByKey("en", domain.key).slug;
  for (const article of getContent("bg").articles) {
    const translated = articleByKey("en", article.key);
    if (translated) map.articles[article.slug] = translated.slug;
  }
  for (const topic of getContent("bg").editorialCategories) {
    const translated = categoryByKey("en", topic.key);
    if (translated) map.topics[topic.slug] = translated.slug;
  }
  return map;
}

/** Per-locale canonical route paths of a service page (hreflang alternates). */
export function serviceRoutePaths(key: ServiceKey): LocalizedPaths {
  return { bg: routes.service(serviceByKey("bg", key).slug), en: routes.service(serviceByKey("en", key).slug) };
}

/** Per-locale canonical route paths of a domain hub. */
export function domainRoutePaths(key: DomainKey): LocalizedPaths {
  return { bg: routes.service(domainByKey("bg", key).slug), en: routes.service(domainByKey("en", key).slug) };
}

/** Per-locale canonical route paths of an article, for the locales in which it exists. */
export function articleRoutePaths(key: string): { paths: LocalizedPaths; availableIn: Locale[] } {
  const bg = articleByKey("bg", key);
  const en = articleByKey("en", key);
  return {
    paths: { bg: routes.article(bg?.slug ?? key), en: routes.article(en?.slug ?? key) },
    availableIn: [...(bg ? (["bg"] as const) : []), ...(en ? (["en"] as const) : [])],
  };
}

/** Per-locale canonical route paths of a topic page. */
export function topicRoutePaths(key: string): LocalizedPaths {
  return {
    bg: routes.insightsCategory(categoryByKey("bg", key)?.slug ?? key),
    en: routes.insightsCategory(categoryByKey("en", key)?.slug ?? key),
  };
}
