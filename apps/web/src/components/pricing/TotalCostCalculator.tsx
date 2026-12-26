"use client";

import Link from "next/link";
import { useEffect, useId } from "react";

import { TotalCostResult, useTotalCostState } from "@/components/pricing/TotalCostResult";
import { Button, ButtonLink, Section, SectionHeading } from "@/components/ui/primitives";
import type { ServiceKey } from "@/content/types";
import type { Locale } from "@/i18n/config";
import { totalCostTexts } from "@/i18n/total-cost";
import { CARE_PLANS, type CarePlanKey } from "@/lib/care-plans";
import { AI_MANAGED_PRICES, CARE_PLAN_PRICES, type PriceItem, priceText, SERVICE_PRICES } from "@/lib/prices";
import { packagePrice, PROJECT_PACKAGES, type ProjectPackageKey } from "@/lib/project-packages";
import { AI_LEVELS, type AiLevel, componentsFromSelection, type CostSelection, EXTRA_SERVICES, TOTAL_COST_ANCHOR } from "@/lib/total-cost";
import type { CostContents } from "@/lib/total-cost-contents";
import { setCostSelection, useCostSelection } from "@/lib/total-cost-store";
import { useSiteFlags } from "@/lib/use-site-flags";

export interface CostNames {
  packages: Record<ProjectPackageKey, string>;
  services: Record<ServiceKey, string>;
  carePlans: Record<CarePlanKey, string>;
  aiLevels: Record<AiLevel, string>;
}

/**
 * Total cost of a project with its support, on the page that already lists every published price. Draws nothing while
 * TOTAL_COST_ENABLED is off. It is a calculation: nothing is ordered, and a quote is asked for with the usual form.
 */
export function TotalCostCalculator({
  locale,
  names,
  contents,
  priceNote,
  quoteHref,
  careGuideHref,
}: {
  locale: Locale;
  names: CostNames;
  contents: Record<string, CostContents>;
  priceNote: string;
  quoteHref: string;
  careGuideHref: string;
}) {
  const flags = useSiteFlags();
  const selection = useCostSelection();
  const state = useTotalCostState();
  const id = useId();
  const t = totalCostTexts[locale];
  const enabled = flags.totalCost;

  // The section appears after the page has loaded, so the browser could not find the anchor by itself.
  useEffect(() => {
    if (enabled && window.location.hash === `#${TOTAL_COST_ANCHOR}`) document.getElementById(TOTAL_COST_ANCHOR)?.scrollIntoView?.();
  }, [enabled]);

  if (!enabled) return null;

  const change = (patch: Partial<CostSelection>) => setCostSelection({ ...selection, ...patch });
  const toggled = <T extends string>(list: readonly T[], value: T, on: boolean) => (on ? [...list, value] : list.filter((item) => item !== value));
  const components = componentsFromSelection(selection, state.own);
  const hasSupport = selection.carePlans.length > 0 || selection.aiLevel !== null;
  const nothing = !selection.package && selection.services.length === 0 && !hasSupport;

  const label = (component: string) => {
    const [kind, key] = component.split(":");
    const lists: Record<string, Record<string, string>> = { package: names.packages, service: names.services, care: names.carePlans, ai: names.aiLevels, external: t.externals };
    return lists[kind]?.[key] ?? key;
  };
  const tick = (key: string, name: string, price: PriceItem, checked: boolean, onChange: (on: boolean) => void) => (
    <label key={key} className="flex min-h-11 cursor-pointer items-start gap-3 py-2 text-body-sm text-fg-secondary">
      <input type="checkbox" className="checkbox mt-0.5" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span className="min-w-0">
        {name} <span className="text-fg-muted">({priceText(locale, price).from})</span>
      </span>
    </label>
  );

  return (
    <Section labelledBy={`${TOTAL_COST_ANCHOR}-title`} tone="raised" size="wide">
      <div id={TOTAL_COST_ANCHOR} className="scroll-mt-24" data-testid="total-cost">
        <SectionHeading id={`${TOTAL_COST_ANCHOR}-title`} title={t.title} lead={t.lead} />
        <div className="mt-stack grid gap-8 lg:grid-cols-2 lg:gap-12">
          <div className="grid min-w-0 content-start gap-6">
            <div>
              <label htmlFor={`${id}-package`} className="field-label">
                {t.form.package}
              </label>
              <select id={`${id}-package`} className="field mt-1.5" value={selection.package ?? ""} onChange={(event) => change({ package: (event.target.value || null) as ProjectPackageKey | null })}>
                <option value="">{t.form.noPackage}</option>
                {PROJECT_PACKAGES.map((item) => {
                  const price = packagePrice(item);
                  return (
                    <option key={item.key} value={item.key}>
                      {names.packages[item.key]} ({price ? priceText(locale, price).from : t.form.packageNoPrice})
                    </option>
                  );
                })}
              </select>
            </div>
            <fieldset>
              <legend className="field-label">{t.form.care}</legend>
              {CARE_PLANS.map(({ key }) => tick(key, names.carePlans[key], CARE_PLAN_PRICES[key], selection.carePlans.includes(key), (on) => change({ carePlans: toggled(selection.carePlans, key, on) })))}
              {flags.careGuide && (
                <Link href={careGuideHref} className="link inline-flex min-h-6 items-center text-body-sm">
                  {t.careGuide}
                </Link>
              )}
            </fieldset>
            <div>
              <label htmlFor={`${id}-ai`} className="field-label">
                {t.form.aiLevel}
              </label>
              <select id={`${id}-ai`} className="field mt-1.5" value={selection.aiLevel ?? ""} onChange={(event) => change({ aiLevel: (event.target.value || null) as AiLevel | null })}>
                <option value="">{t.form.noAi}</option>
                {AI_LEVELS.map((level) => (
                  <option key={level} value={level}>
                    {names.aiLevels[level]} ({priceText(locale, AI_MANAGED_PRICES[level]).from})
                  </option>
                ))}
              </select>
            </div>
            {hasSupport && (
              <div>
                <Button variant="secondary" size="sm" onClick={() => change({ carePlans: [], aiLevel: null })}>
                  {t.form.removeSupport}
                </Button>
              </div>
            )}
            <fieldset>
              <legend className="field-label">{t.form.services}</legend>
              {EXTRA_SERVICES.map((key) => tick(key, names.services[key], SERVICE_PRICES[key], selection.services.includes(key), (on) => change({ services: toggled(selection.services, key, on) })))}
            </fieldset>
          </div>
          <div className="grid min-w-0 content-start gap-6">
            {nothing ? (
              <p className="rounded-[var(--radius-lg)] border border-dashed border-line-strong p-6 text-fg-muted" data-testid="total-cost-empty">
                {t.form.empty}
              </p>
            ) : (
              <>
                <TotalCostResult locale={locale} components={components} state={state} label={label} contents={contents} priceNote={priceNote} />
                <div>
                  <ButtonLink href={quoteHref} icon="arrowRight">
                    {t.quote}
                  </ButtonLink>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </Section>
  );
}
