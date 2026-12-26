"use client";

import { conditionLabel } from "@/components/configurator/ReviewExplanation";
import { TotalCostResult, type TotalCostState } from "@/components/pricing/TotalCostResult";
import type { SiteContent } from "@/content";
import type { Locale } from "@/i18n/config";
import { totalCostTexts } from "@/i18n/total-cost";
import type { ConfiguratorReview } from "@/lib/configurator";
import { componentsFromReview, type ExternalKey, isSupport } from "@/lib/total-cost";
import { useSiteFlags } from "@/lib/use-site-flags";

/**
 * Total cost of the configured project over a period, from the same review the server just computed. Draws nothing
 * while TOTAL_COST_ENABLED is off.
 */
export function ReviewTotalCost({
  locale,
  texts,
  review,
  features,
  itemName,
  packagesHref,
  state,
}: {
  locale: Locale;
  texts: SiteContent["configurator"];
  review: ConfiguratorReview;
  features: string[];
  itemName: (kind: string, key: string) => string;
  packagesHref: string;
  state: TotalCostState;
}) {
  const enabled = useSiteFlags().totalCost;
  if (!enabled) return null;
  const t = totalCostTexts[locale];
  const all = componentsFromReview(review, features, state.own);
  const components = state.withSupport ? all : all.filter((component) => !isSupport(component));

  const label = (id: string) => {
    const kind = id.slice(0, id.indexOf(":"));
    const key = id.slice(id.indexOf(":") + 1);
    if (kind === "external") return t.externals[key as ExternalKey];
    if (kind === "assessment") return conditionLabel(texts, key);
    return itemName(kind === "care" ? "care_plan" : kind, key);
  };

  return (
    <section className="grid gap-4" data-testid="review-total-cost">
      <h3 className="t-h3">{t.title}</h3>
      {all.some(isSupport) && (
        <label className="flex min-h-11 cursor-pointer items-center gap-3 text-body-sm text-fg-secondary">
          <input type="checkbox" className="checkbox" checked={state.withSupport} onChange={(event) => state.setWithSupport(event.target.checked)} />
          <span>{t.form.includeSupport}</span>
        </label>
      )}
      <TotalCostResult locale={locale} components={components} state={state} label={label} contents={{ [`package:${review.package}`]: { href: `${packagesHref}#${review.package}` } }} headingLevel="h4" />
    </section>
  );
}
