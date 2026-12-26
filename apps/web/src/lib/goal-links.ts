import { getContent, serviceByKey } from "@/content";
import type { ServiceKey } from "@/content/types";
import { type Locale, localizePath } from "@/i18n/config";
import type { GoalTarget } from "@/lib/goals";
import { routes } from "@/lib/routes";
import { isToolAvailable, type ToolKey, toolByKey } from "@/lib/tools";

export interface GoalLink {
  title: string;
  href: string;
  /** Tools only, from the registry. */
  minutes?: number;
}
export type GoalLinks = Partial<Record<GoalTarget, GoalLink>>;

/** Where "I don't know where to start" leads: the help with choosing a tool on the tools page. */
export const TOOL_HELP_ANCHOR = "koi-instrument";

/**
 * Titles and addresses for the quick choice, from the content and the registries. A switched-off tool has no entry.
 * The configurator is always listed here: whether it is on is known only in the browser (components/home/GoalPicker).
 */
export function goalLinks(locale: Locale): GoalLinks {
  const { v5, tools, projectPackages, carePlans, reference } = getContent(locale);
  const page = (title: string, path: string): GoalLink => ({ title, href: localizePath(locale, path) });
  const service = (key: ServiceKey): GoalLink => {
    const item = serviceByKey(locale, key);
    return page(item.shortTitle, routes.service(item.slug));
  };
  const tool = (key: ToolKey): GoalLink | undefined => {
    const definition = toolByKey(key);
    if (!isToolAvailable(definition)) return undefined;
    return { ...page(tools.items.find((item) => item.key === key)!.title, definition.path), minutes: definition.minutes };
  };
  const links: Record<GoalTarget, GoalLink | undefined> = {
    websites: page(v5.nav.websites, routes.websites),
    configurator: page(v5.future.hero.configureCta, routes.configurator),
    packages: page(projectPackages.title, routes.projectPackages),
    analytics: service("analytics"),
    seo: service("seo"),
    roi: tool("roi"),
    finder: tool("finder"),
    automation: service("automation"),
    integrations: service("integrations"),
    data_integration: tool("data_integration"),
    patterns: page(reference.patterns.title, routes.patterns),
    security: service("security_performance"),
    observability: tool("observability"),
    care_plans: page(carePlans.title, routes.carePlans),
    maintenance: service("maintenance"),
  };
  return Object.fromEntries(Object.entries(links).filter(([, link]) => link)) as GoalLinks;
}
