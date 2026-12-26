import { getContent } from "@/content";
import { type Locale, localizePath } from "@/i18n/config";
import { CARE_PLANS } from "@/lib/care-plans";
import { PROJECT_PACKAGES } from "@/lib/project-packages";
import { routes } from "@/lib/routes";
import { AI_LEVELS } from "@/lib/total-cost";

/** What a line of the total cost pays for: the published lists, and the page that describes it in full. */
export interface CostContents {
  href: string;
  included?: readonly string[];
  excluded?: readonly string[];
}

/**
 * Contents by component id (lib/total-cost.ts), taken from the published descriptions only. Built on the server; the
 * amounts never come from here.
 */
export function costContents(locale: Locale): Record<string, CostContents> {
  const { projectPackages, carePlans, aiManaged, services } = getContent(locale);
  const href = (path: string) => localizePath(locale, path);
  const managed = href(routes.service(services.find((service) => service.key === "ai_managed")!.slug));
  return Object.fromEntries<CostContents>([
    ...PROJECT_PACKAGES.map(({ key }): [string, CostContents] => {
      const { includes, excludes } = projectPackages.packages[key];
      return [`package:${key}`, { href: href(`${routes.projectPackages}#${key}`), included: includes, excluded: excludes }];
    }),
    ...CARE_PLANS.map(({ key }): [string, CostContents] => {
      const { covers, excludes } = carePlans.plans[key];
      return [`care:${key}`, { href: href(routes.carePlans), included: covers, excluded: [excludes] }];
    }),
    ...AI_LEVELS.map((key): [string, CostContents] => {
      const { included, excluded } = aiManaged.levels.items[key];
      return [`ai:${key}`, { href: managed, included, excluded }];
    }),
  ]);
}
