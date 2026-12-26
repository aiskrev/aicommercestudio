import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { findDomain, findService } from "@/content";
import { type Locale, localizePath, locales, splitLocale, toInternalPath, usesInternalSegments } from "@/i18n/config";
import { goalTexts } from "@/i18n/goals";
import { FLAG_DEFAULTS } from "@/lib/feature-flags";
import { goalLinks } from "@/lib/goal-links";
import { GOAL_KEYS, GOAL_TARGETS, type GoalKey, type GoalTarget, goalAnswer } from "@/lib/goals";
import { TOOL_PAGE_SLUGS } from "@/lib/tool-slugs";

const APP = resolve(__dirname, "../app/[locale]");
const page = (...folders: string[]) => existsSync(resolve(APP, ...folders, "page.tsx"));
const TOOL_SLUGS = Object.values(TOOL_PAGE_SLUGS).map((slug) => slug.bg as string);

/** Follows a public address to the page file behind it, the way src/proxy.ts and the router do. */
function pageExists(href: string, locale: Locale): boolean {
  const path = href.split(/[?#]/)[0];
  if (usesInternalSegments(path)) return false;
  const route = splitLocale(toInternalPath(path));
  if (route?.locale !== locale) return false;
  const [section, slug, ...rest] = route.segments;
  if (rest.length > 0) return false;
  if (!slug) return page(section);
  if (page(section, slug)) return true;
  if (section === "uslugi") return page(section, "[slug]") && Boolean(findService(locale, slug) ?? findDomain(locale, slug));
  if (section === "instrumenti") return page(section, "[tool]") && TOOL_SLUGS.includes(slug);
  return false;
}

/** With every switch as shipped: tools on, the configurator off. */
const EXPECTED: Record<GoalKey, { best: GoalTarget; alternative: GoalTarget; bg: [string, string]; en: [string, string] }> = {
  new_site: {
    best: "websites",
    alternative: "packages",
    bg: ["/bg/izrabotka-na-saytove", "/bg/proektni-paketi"],
    en: ["/en/website-development", "/en/project-packages"],
  },
  more_orders: {
    best: "analytics",
    alternative: "seo",
    bg: ["/bg/uslugi/analizi-i-konversii", "/bg/uslugi/seo-optimizatsiya"],
    en: ["/en/services/analytics-and-conversion", "/en/services/seo-optimization"],
  },
  stop_manual_transfer: {
    best: "roi",
    alternative: "automation",
    bg: ["/bg/instrumenti/roi-kalkulator", "/bg/uslugi/avtomatizatsiya-na-procesi"],
    en: ["/en/tools/roi-calculator", "/en/services/business-process-automation"],
  },
  connect_systems: {
    best: "integrations",
    alternative: "data_integration",
    bg: ["/bg/uslugi/api-integratsii-oblak-i-sigurnost", "/bg/instrumenti/integratsiya-na-danni"],
    en: ["/en/services/api-integrations-cloud-security", "/en/tools/data-integration"],
  },
  reliability: {
    best: "security",
    alternative: "observability",
    bg: ["/bg/uslugi/zashtita-i-uskoryavane-na-saytove", "/bg/instrumenti/nablyudaemost-i-nadezhdnost"],
    en: ["/en/services/website-security-and-performance", "/en/tools/observability-reliability"],
  },
  support: {
    best: "care_plans",
    alternative: "maintenance",
    bg: ["/bg/paketi", "/bg/uslugi/poddrazhka-na-online-magazini"],
    en: ["/en/care-plans", "/en/services/ecommerce-maintenance"],
  },
};

const offered = (locale: Locale, configurator: boolean) => {
  const links = goalLinks(locale);
  return (target: GoalTarget) => Boolean(links[target]) && (target !== "configurator" || configurator);
};

afterEach(() => vi.unstubAllEnvs());

describe("the quick choice by goal", () => {
  it("covers the six goals", () => {
    expect([...GOAL_KEYS]).toEqual(["new_site", "more_orders", "stop_manual_transfer", "connect_systems", "reliability", "support"]);
  });

  describe.each(locales)("in %s", (locale) => {
    it.each(GOAL_KEYS)("%s leads to the expected page and one alternative", (goal) => {
      const links = goalLinks(locale);
      const answer = goalAnswer(goal, offered(locale, false));
      expect(answer).toEqual({ best: EXPECTED[goal].best, alternative: EXPECTED[goal].alternative });
      expect([links[answer.best]!.href, links[answer.alternative]!.href]).toEqual(EXPECTED[goal][locale]);
    });

    it("gives two different existing pages for every goal, whatever is switched off", () => {
      const tools = ["tool_roi", "tool_finder", "tool_data_integration", "tool_observability"] as const;
      expect(tools.every((flag) => flag in FLAG_DEFAULTS)).toBe(true);
      for (let mask = 0; mask < 2 ** tools.length; mask++) {
        vi.stubEnv("TOOL_FLAGS", tools.map((flag, index) => `${flag}=${mask & (1 << index) ? "off" : "on"}`).join(","));
        for (const configurator of [false, true]) {
          for (const goal of GOAL_KEYS) {
            const links = goalLinks(locale);
            const { best, alternative } = goalAnswer(goal, offered(locale, configurator));
            const where = `${locale} ${goal} mask ${mask} configurator ${configurator}`;
            expect(best, where).not.toBe(alternative);
            for (const target of [best, alternative]) {
              expect(links[target], `${where}: ${target}`).toBeTruthy();
              expect(pageExists(links[target]!.href, locale), `${where}: ${links[target]!.href}`).toBe(true);
              if (!configurator) expect(target, where).not.toBe("configurator");
            }
          }
        }
      }
    });

    it("offers the configurator for a new site only while it is on", () => {
      expect(goalAnswer("new_site", offered(locale, true)).alternative).toBe("configurator");
      expect(goalAnswer("new_site", offered(locale, false)).alternative).toBe("packages");
      expect(goalLinks(locale).configurator!.href).toBe(localizePath(locale, "/konfigurator"));
    });

    it("has a name for every goal and a reason for every page", () => {
      const text = goalTexts[locale];
      expect(Object.keys(text.goals).sort()).toEqual([...GOAL_KEYS].sort());
      expect(Object.keys(text.reasons).sort()).toEqual([...GOAL_TARGETS].sort());
      expect(JSON.stringify(text)).not.toMatch(/гарантир|guarantee|100%|ще увелич|will increase/i);
      if (locale === "en") expect(JSON.stringify([text, goalLinks("en")])).not.toMatch(/[Ѐ-ӿ]/);
    });
  });

  it("does not take a made-up address for a page", () => {
    for (const href of ["/bg/nyama-takava", "/bg/uslugi/nyama-takava", "/en/uslugi", "/bg/instrumenti/x", "/en/services/seo-optimizatsiya"]) {
      expect(pageExists(href, href.startsWith("/bg") ? "bg" : "en"), href).toBe(false);
    }
  });
});
