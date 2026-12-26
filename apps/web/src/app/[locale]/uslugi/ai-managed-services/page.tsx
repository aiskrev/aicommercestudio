import { Suspense } from "react";

import { VeloraBackdrop } from "@/components/velora/VeloraBackdrop";
import { ContactForm } from "@/components/contact/ContactForm";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { ValueReportExample } from "@/components/reports/ValueReportExample";
import { AiOpsDiagram } from "@/components/sections/AiOpsDiagram";
import { Faq } from "@/components/sections/Faq";
import { PriceTag } from "@/components/sections/PriceTag";
import { ProcessTimeline } from "@/components/sections/ProcessTimeline";
import { JsonLd } from "@/components/seo/JsonLd";
import { Icon, type IconName } from "@/components/ui/Icon";
import { EditorialSplit } from "@/components/ui/patterns";
import {
  ButtonLink,
  CheckList,
  Container,
  Eyebrow,
  FeatureIndex,
  Section,
  SectionHeading,
  cx,
} from "@/components/ui/primitives";
import { domainByKey, getContent, serviceByKey, serviceRoutePaths } from "@/content";
import { LEVEL_DIMENSIONS, type OperationsKey, type PackageCell } from "@/content/bg/ai-managed";
import { localizePath } from "@/i18n/config";
import { getDictionary } from "@/i18n";
import { contactFormProps } from "@/lib/contact-form-props";
import { isDomainPublished } from "@/lib/domains";
import { resolveLocale } from "@/lib/params";
import { AI_MANAGED_PRICES } from "@/lib/prices";
import { routes } from "@/lib/routes";
import { buildMetadata, faqJsonLd, serviceJsonLd } from "@/lib/seo";

const OPERATION_ICONS: Record<OperationsKey, IconName> = {
  reliability: "activity",
  execution: "workflow",
  cost: "chart",
  quality: "target",
  review: "users",
  incidents: "alert",
  optimization: "refresh",
  governance: "shield",
};

/**
 * AI Managed Services landing page (dedicated route; the generic service template skips this service).
 * Public URLs: /bg/uslugi/ai-managed-services and /en/services/ai-managed-services.
 * Nothing on this page claims live monitoring, prices, SLAs or results.
 */
export async function generateMetadata({ params }: PageProps<"/[locale]/uslugi/ai-managed-services">) {
  const locale = await resolveLocale(params);
  const service = serviceByKey(locale, "ai_managed");
  return buildMetadata({
    locale,
    title: service.metaTitle,
    description: service.metaDescription,
    path: serviceRoutePaths("ai_managed"),
  });
}

function Cell({ value, labels }: { value: PackageCell; labels: { included: string; notIncluded: string } }) {
  if (value === "yes") {
    return (
      <>
        <Icon name="check" className="mx-auto h-5 w-5 text-brand" />
        <span className="sr-only">{labels.included}</span>
      </>
    );
  }
  if (value === "no") {
    return (
      <>
        <span aria-hidden="true" className="text-fg-subtle">
          —
        </span>
        <span className="sr-only">{labels.notIncluded}</span>
      </>
    );
  }
  return <span className="text-fg-secondary">{value}</span>;
}

export default async function AiManagedServicesPage({ params }: PageProps<"/[locale]/uslugi/ai-managed-services">) {
  const locale = await resolveLocale(params);
  const { aiManaged: page } = getContent(locale);
  const dict = getDictionary(locale);
  const service = serviceByKey(locale, "ai_managed");
  const href = (path: string) => localizePath(locale, path);
  const path = href(routes.service(service.slug));
  const domain = domainByKey(locale, "managed_operations");
  const formProps = contactFormProps(locale);
  const inquiryHref = `${path}#ams-inquiry`;

  return (
    <>
      <JsonLd
        data={[
          serviceJsonLd(
            { title: service.title, metaDescription: service.metaDescription, path, type: service.shortTitle },
            locale,
          ),
          faqJsonLd(page.faq),
        ]}
      />
      <Breadcrumbs
        items={[
          { name: dict.common.home, path: href(routes.home) },
          { name: dict.nav.services, path: href(routes.services) },
          ...(isDomainPublished("managed_operations")
            ? [{ name: domain.name, path: href(routes.service(domain.slug)) }]
            : []),
          { name: service.shortTitle, path },
        ]}
      />

      {/* 1. hero */}
      <div className="relative overflow-hidden border-b border-line-subtle">
        <VeloraBackdrop />
        <Container className="relative grid gap-12 pb-14 pt-10 sm:pb-20 sm:pt-12 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:items-center">
          <div>
          <Eyebrow>{page.hero.eyebrow}</Eyebrow>
          <h1 className="t-h1 mt-5 max-w-4xl">{page.hero.title}</h1>
          <p className="t-lead mt-6 max-w-3xl">{page.hero.subtitle}</p>
          <div className="mt-9 flex flex-col gap-3 sm:flex-row">
            <ButtonLink href={inquiryHref} size="lg" icon="arrowRight">
              {page.hero.primaryCta}
            </ButtonLink>
            <ButtonLink href={href(routes.services)} variant="secondary" size="lg">
              {page.hero.secondaryCta}
            </ButtonLink>
          </div>
          <blockquote className="mt-10 max-w-3xl border-l-2 border-brand pl-5 text-lg leading-relaxed text-fg-secondary">
            {page.hero.positioning}
          </blockquote>
          </div>
          <AiOpsDiagram title={page.diagram.title} caption={page.diagram.caption} steps={page.diagram.steps} vertical />
        </Container>
      </div>

      {/* in-page navigation: stays under the header while reading the long page */}
      <nav aria-label={dict.common.onThisPage} className="sticky top-16 z-30 border-b border-line-subtle bg-ink-950/92 backdrop-blur-md">
        <Container>
          <ul className="-mx-1 flex gap-1 overflow-x-auto py-2.5 [scrollbar-width:none]">
            {page.sectionNav.map((item) => (
              <li key={item.id} className="shrink-0">
                <a
                  href={`#${item.id}`}
                  className="inline-flex h-9 items-center rounded-[var(--radius-sm)] px-3 text-sm font-medium text-fg-muted transition-colors hover:bg-surface-2 hover:text-fg"
                >
                  {item.label}
                </a>
              </li>
            ))}
            <li className="ml-auto shrink-0 pl-2">
              <a href="#ams-inquiry" className="btn btn-primary btn-sm">
                {page.hero.primaryCta}
              </a>
            </li>
          </ul>
        </Container>
      </nav>

      {/* 2. value proposition */}
      <Section labelledBy="ams-value">
        <SectionHeading id="ams-value" title={page.value.title} lead={page.value.lead} />
        <FeatureIndex items={page.value.items} className="mt-10" />
        <h3 className="t-h3 mt-14 text-xl">{page.value.differentiationTitle}</h3>
        <dl className="mt-6 border-t border-line-subtle">
          {page.value.differentiation.map((row) => (
            <div key={row.other} className="grid gap-2 border-b border-line-subtle py-5 md:grid-cols-[16rem_minmax(0,1fr)] md:gap-8">
              <dt className="font-semibold text-fg">{row.other}</dt>
              <dd className="leading-relaxed text-fg-muted">{row.difference}</dd>
            </div>
          ))}
        </dl>
      </Section>

      {/* 3. who this is for */}
      <Section labelledBy="ams-audience" alt>
        <SectionHeading id="ams-audience" title={page.audience.title} lead={page.audience.lead} />
        <FeatureIndex items={page.audience.segments} className="mt-10" />
      </Section>

      {/* 4. problems we solve */}
      <Section labelledBy="ams-problems" tone="raised">
        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] lg:items-end">
          <SectionHeading id="ams-problems" title={page.problems.title} />
          <p className="border-l-2 border-brand pl-5 text-lg font-semibold leading-relaxed text-fg">{page.problems.keyMessage}</p>
        </div>
        <p className="t-lead mt-8 max-w-3xl">{page.problems.lead}</p>
        <ul className="mt-10 grid gap-px overflow-hidden rounded-[var(--radius-lg)] border border-line-subtle bg-line-subtle sm:grid-cols-2 lg:grid-cols-3">
          {page.problems.causes.map((cause) => (
            <li key={cause.title} className="bg-surface-1 p-5">
              <p className="font-semibold text-fg">{cause.title}</p>
              <p className="mt-1 text-nav leading-relaxed text-fg-muted">{cause.description}</p>
            </li>
          ))}
        </ul>
        <p className="mt-6 max-w-3xl text-sm text-fg-muted">{page.problems.disclaimer}</p>
      </Section>

      {/* operating areas: what we do, what you receive, what your system needs */}
      <Section labelledBy="ams-operations">
        <SectionHeading id="ams-operations" title={page.operations.title} lead={page.operations.lead} />
        <ol className="mt-10 grid gap-px overflow-hidden rounded-[var(--radius-lg)] border border-line-subtle bg-line-subtle" data-testid="ams-operations">
          {page.operations.items.map((item) => (
            <li key={item.key} className="grid gap-4 bg-surface-1 p-5 sm:p-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1fr)] lg:gap-8" data-area={item.key}>
              <div className="flex gap-4">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-md)] border border-line-default text-brand" aria-hidden="true">
                  <Icon name={OPERATION_ICONS[item.key]} className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <h3 className="font-semibold text-fg">{item.title}</h3>
                  <p className="mt-1 text-body-sm leading-relaxed text-fg-muted">{item.description}</p>
                </div>
              </div>
              <dl className="contents">
                <div className="border-t border-line-subtle pt-3 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
                  <dt className="t-label">{page.operations.deliverableLabel}</dt>
                  <dd className="mt-1.5 text-body-sm leading-relaxed text-fg-secondary">{item.deliverable}</dd>
                </div>
                <div className="border-t border-line-subtle pt-3 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
                  <dt className="t-label">{page.operations.requiresLabel}</dt>
                  <dd className="mt-1.5 text-body-sm leading-relaxed text-fg-secondary">{item.requires}</dd>
                </div>
              </dl>
            </li>
          ))}
        </ol>
        <p className="mt-5 flex max-w-3xl gap-2 text-sm text-fg-muted">
          <Icon name="info" className="mt-0.5 h-4 w-4 shrink-0" />
          {page.operations.note}
        </p>
      </Section>

      {/* 5. what we monitor */}
      <Section labelledBy="ams-monitoring" alt>
        <SectionHeading id="ams-monitoring" title={page.monitoring.title} lead={page.monitoring.lead} />
        <div className="mt-10 grid gap-px overflow-hidden rounded-[var(--radius-lg)] border border-line-subtle bg-line-subtle lg:grid-cols-2">
          <div className="bg-surface-1 p-6 sm:p-8">
            <p className="inline-flex items-center gap-2 text-sm font-semibold text-success">
              <span className="h-2 w-2 rounded-full bg-success" aria-hidden="true" />
              {page.monitoring.availableTitle}
            </p>
            <CheckList items={page.monitoring.available} className="mt-5" />
          </div>
          <div className="bg-surface-1 p-6 sm:p-8">
            <p className="inline-flex items-center gap-2 text-sm font-semibold text-warning">
              <span className="h-2 w-2 rounded-full bg-warning" aria-hidden="true" />
              {page.monitoring.integrationsTitle}
            </p>
            <CheckList items={page.monitoring.integrations} className="mt-5" />
          </div>
        </div>
        <p className="mt-5 flex max-w-3xl gap-2 text-sm text-fg-muted">
          <Icon name="info" className="mt-0.5 h-4 w-4 shrink-0" />
          {page.monitoring.note}
        </p>
        <div className="mt-16 grid gap-12 lg:grid-cols-2 lg:gap-16">
          <div>
            <h3 className="t-h3-lg">{page.maintenance.title}</h3>
            <p className="mt-2 text-fg-muted">{page.maintenance.lead}</p>
            <CheckList items={page.maintenance.items} className="mt-5" />
            <p className="mt-5 border-l-2 border-warning/60 pl-4 text-sm text-fg-muted">{page.maintenance.boundary}</p>
          </div>
          <div>
            <h3 className="t-h3-lg">{page.improvement.title}</h3>
            <CheckList items={page.improvement.items} className="mt-5" />
          </div>
        </div>
      </Section>

      {/* 6. quality and reliability */}
      <Section labelledBy="ams-quality">
        <SectionHeading id="ams-quality" title={page.quality.title} lead={page.quality.lead} />
        <ul className="mt-10 grid gap-x-12 md:grid-cols-2">
          {page.quality.items.map((item) => (
            <li key={item.title} className="border-t border-line-subtle py-5">
              <p className="font-semibold text-fg">{item.title}</p>
              <p className="mt-1 text-body-sm leading-relaxed text-fg-muted">{item.description}</p>
            </li>
          ))}
        </ul>
        <p className="mt-4 max-w-3xl text-sm text-fg-muted">{page.quality.disclaimer}</p>
        <details className="accordion group mt-10 rounded-[var(--radius-lg)] border border-line-default bg-surface-1">
          <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 px-6 py-5 [&::-webkit-details-marker]:hidden">
            <span>
              <span className="block font-semibold text-fg">{page.quality.examplesTitle}</span>
              <span className="mt-1 inline-flex rounded-[5px] border border-warning/35 bg-warning/[0.08] px-2 py-0.5 text-xs font-semibold text-warning">
                {page.quality.examplesNote}
              </span>
            </span>
            <Icon name="chevronDown" className="h-5 w-5 text-brand transition-transform group-open:rotate-180" />
          </summary>
          <div className="grid gap-px border-t border-line-subtle bg-line-subtle md:grid-cols-2">
            {page.quality.examples.map((example) => (
              <div key={example.system} className="bg-surface-1 p-6" data-testid="evaluation-example">
                <p className="font-semibold text-fg">{example.system}</p>
                <CheckList items={example.criteria} className="mt-4 text-sm" />
              </div>
            ))}
          </div>
        </details>
      </Section>

      {/* 7. security and governance */}
      <Section labelledBy="ams-security" alt>
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div>
            <SectionHeading id="ams-security" title={page.security.title} lead={page.security.lead} />
            <p className="mt-8 border-l-2 border-brand pl-5 text-lg font-semibold leading-relaxed text-fg">
              {page.security.principle}
            </p>
          </div>
          <CheckList items={page.security.items} className="self-start" />
        </div>
      </Section>

      {/* 8. cost optimization */}
      <Section labelledBy="ams-cost">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <SectionHeading id="ams-cost" title={page.cost.title} lead={page.cost.lead} />
          <div>
            <CheckList items={page.cost.items} />
            <p className="mt-6 text-sm text-fg-muted">{page.cost.note}</p>
          </div>
        </div>
        {/* mid-page conversion point */}
        <div className="mt-16 flex flex-col gap-5 rounded-[var(--radius-lg)] border border-brand/35 bg-brand/[0.05] p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <p className="max-w-2xl text-lg font-semibold text-fg">{page.cta.title}</p>
          <ButtonLink href={inquiryHref} icon="arrowRight" className="shrink-0">
            {page.hero.primaryCta}
          </ButtonLink>
        </div>
      </Section>

      {/* incident response */}
      <Section labelledBy="ams-incidents" alt>
        <SectionHeading id="ams-incidents" title={page.incidents.title} lead={page.incidents.lead} />
        <ol className="mt-10 grid gap-x-10 sm:grid-cols-2 lg:grid-cols-4">
          {page.incidents.steps.map((step, index) => (
            <li key={step.title} className="border-t border-line-subtle py-5">
              <span className="font-mono text-sm text-brand">{String(index + 1).padStart(2, "0")}</span>
              <p className="mt-2 font-semibold text-fg">{step.title}</p>
              <p className="mt-1 text-nav leading-relaxed text-fg-muted">{step.description}</p>
            </li>
          ))}
        </ol>
        <p className="mt-4 max-w-3xl text-sm text-fg-muted">{page.incidents.note}</p>
      </Section>

      {/* planned AI Operations Portal: modules only, no data (docs/AI_OPERATIONS_PORTAL.md) */}
      <Section labelledBy="ams-portal" alt>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <SectionHeading id="ams-portal" title={page.portal.title} lead={page.portal.lead} />
          <span className="badge badge-warning" data-testid="portal-status">
            {page.portal.badge}
          </span>
        </div>
        <ul className="mt-10 grid gap-4 md:grid-cols-2 xl:grid-cols-3" data-testid="portal-modules">
          {page.portal.modules.map((module) => (
            <li key={module.key} className="rounded-[var(--radius-lg)] border border-dashed border-line-strong p-5">
              <div className="flex items-center justify-between gap-3">
                <h3 className="font-semibold text-fg">{module.title}</h3>
                <span className="text-xs font-medium text-fg-subtle">{page.portal.badge}</span>
              </div>
              <ul className="mt-3 grid gap-1.5 text-sm text-fg-muted">
                {module.items.map((entry) => (
                  <li key={entry} className="flex items-start gap-2">
                    <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-fg-subtle" aria-hidden="true" />
                    {entry}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
        <h3 className="t-h3 mt-12">{page.portal.principlesTitle}</h3>
        <CheckList items={page.portal.principles} className="mt-5 max-w-3xl" />
        <ValueReportExample locale={locale} />
      </Section>

      {/* 9. onboarding */}
      <Section labelledBy="ams-onboarding">
        <SectionHeading id="ams-onboarding" title={page.onboarding.title} lead={page.onboarding.lead} />
        <ProcessTimeline steps={page.onboarding.steps} className="mt-14" />
      </Section>

      {/* 10. packages */}
      <Section labelledBy="ams-packages" alt>
        <SectionHeading id="ams-packages" title={page.packages.title} lead={page.packages.lead} />
        <p className="mt-6 flex max-w-3xl gap-2 text-sm text-fg-muted" data-testid="levels-proposed-note">
          <Icon name="info" className="mt-0.5 h-4 w-4 shrink-0" />
          {page.packages.proposedNote}
        </p>
        <ul className="mt-10 grid gap-5 lg:grid-cols-3">
          {page.packages.items.map((pkg, index) => (
            <li
              key={pkg.key}
              className={cx("card flex flex-col p-6 sm:p-7", index === 1 && "card-accent")}
              data-testid={`package-${pkg.key}`}
            >
              <p className="font-display text-[1.7rem] font-bold tracking-[-0.02em] text-fg">{pkg.name}</p>
              <p className="mt-2 text-nav text-fg-muted">{pkg.audience}</p>
              <p className="mt-4 text-fg-secondary">{pkg.summary}</p>
              <div className="mt-5 border-y border-line-subtle py-3">
                <PriceTag locale={locale} price={AI_MANAGED_PRICES[pkg.key]} testId={`package-price-${pkg.key}`} />
                <p className="mt-1 font-mono text-xs text-brand">{page.packages.priceLabel}</p>
              </div>
              <CheckList items={pkg.includes} className="mt-5 flex-1 text-sm" />
              <ButtonLink href={inquiryHref} variant={index === 1 ? "primary" : "secondary"} className="mt-6 w-full">
                {page.packages.cta}
              </ButtonLink>
            </li>
          ))}
        </ul>

        <div className="card mt-10 overflow-x-auto">
          <table className="w-full min-w-[36rem] text-left text-sm">
            <caption className="px-5 pt-5 text-left text-lg font-semibold text-fg">{page.packages.comparisonTitle}</caption>
            <thead className="border-b border-line-default text-caption text-fg-muted">
              <tr>
                <th scope="col" className="px-5 py-4 font-medium">
                  {page.packages.comparisonFeature}
                </th>
                {page.packages.items.map((pkg) => (
                  <th key={pkg.key} scope="col" className="px-5 py-4 text-center font-medium">
                    {pkg.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line-subtle">
              {page.packages.comparison.map((row) => (
                <tr key={row.feature}>
                  <th scope="row" className="px-5 py-3.5 font-medium text-fg">
                    {row.feature}
                  </th>
                  {row.values.map((value, index) => (
                    <td key={`${row.feature}-${index}`} className="px-5 py-3.5 text-center">
                      <Cell value={value} labels={page.packages} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-6 grid gap-3 text-sm text-fg-muted md:grid-cols-2">
          <p className="flex gap-2">
            <Icon name="info" className="mt-0.5 h-4 w-4 shrink-0" />
            {page.packages.thirdPartyNote}
          </p>
          <p className="flex gap-2" data-testid="no-sla-note">
            <Icon name="info" className="mt-0.5 h-4 w-4 shrink-0" />
            {page.packages.noSlaNote}
          </p>
        </div>
      </Section>

      {/* 10b. every level on every dimension */}
      <Section labelledBy="ams-levels">
        <SectionHeading id="ams-levels" title={page.levels.title} lead={page.levels.lead} />
        <p className="mt-6 max-w-3xl text-sm text-fg-muted">{page.levels.proposedNote}</p>
        <div className="mt-10 grid gap-4">
          {page.packages.items.map((pkg, index) => (
            <details key={pkg.key} className="accordion group card p-0" data-testid={`level-${pkg.key}`} open={index === 0}>
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 sm:px-7 [&::-webkit-details-marker]:hidden">
                <span>
                  <span className="block font-display text-xl font-bold text-fg">{pkg.name}</span>
                  <span className="mt-1 block text-sm text-fg-muted">{pkg.audience}</span>
                </span>
                <Icon name="chevronDown" className="h-5 w-5 shrink-0 text-brand transition-transform group-open:rotate-180" />
              </summary>
              <dl className="grid gap-x-10 gap-y-6 border-t border-line-subtle px-5 py-6 sm:px-7 md:grid-cols-2">
                {LEVEL_DIMENSIONS.map((dimension) => (
                  <div key={dimension} className="min-w-0" data-dimension={dimension}>
                    <dt className="t-label">{page.levels.dimensions[dimension]}</dt>
                    <dd className="mt-2">
                      <ul className="grid gap-1.5 text-body-sm text-fg-secondary">
                        {page.levels.items[pkg.key][dimension].map((item) => (
                          <li key={item} className="flex gap-2.5">
                            <span className={cx("mt-2 h-1.5 w-1.5 shrink-0 rounded-[2px]", dimension === "excluded" ? "bg-danger" : "bg-brand")} aria-hidden="true" />
                            {item}
                          </li>
                        ))}
                      </ul>
                    </dd>
                  </div>
                ))}
              </dl>
            </details>
          ))}
        </div>
      </Section>

      {/* 10c. current and planned capability */}
      <Section labelledBy="ams-availability" alt>
        <SectionHeading id="ams-availability" title={page.availability.title} lead={page.availability.lead} />
        <div className="mt-10 grid gap-8 lg:grid-cols-2">
          <div className="card p-6 sm:p-7" data-testid="capability-current">
            <h3 className="t-h3-lg">{page.availability.currentTitle}</h3>
            <CheckList items={page.availability.current} className="mt-5" />
          </div>
          <div className="card border-dashed p-6 sm:p-7" data-testid="capability-planned">
            <h3 className="t-h3-lg">
              {page.availability.plannedTitle} <span className="badge align-middle">{page.portal.badge}</span>
            </h3>
            <ul className="mt-5 grid gap-3">
              {page.availability.planned.map((item) => (
                <li key={item} className="flex gap-3 text-fg-secondary">
                  <Icon name="clock" className="mt-1 h-4 w-4 shrink-0 text-fg-subtle" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <p className="mt-6 flex max-w-3xl gap-2 text-sm text-fg-muted">
          <Icon name="info" className="mt-0.5 h-4 w-4 shrink-0" />
          {page.availability.note}
        </p>
      </Section>

      {/* 11. scope and exclusions */}
      <Section labelledBy="ams-scope">
        <SectionHeading id="ams-scope" title={page.scope.title} />
        <div className="mt-10 grid gap-12 lg:grid-cols-2 lg:gap-16">
          <div>
            <h3 className="t-h3-lg">{page.scope.includedTitle}</h3>
            <CheckList items={page.scope.included} className="mt-5" />
          </div>
          <div>
            <h3 className="t-h3-lg">{page.scope.excludedTitle}</h3>
            <ul className="mt-5 grid gap-3">
              {page.scope.excluded.map((item) => (
                <li key={item} className="flex gap-3 text-fg-secondary">
                  <Icon name="close" className="mt-1 h-4 w-4 shrink-0 text-danger" />
                  {item}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Section>

      {/* 12. FAQ */}
      <Section labelledBy="ams-faq" alt>
        <EditorialSplit aside={<SectionHeading id="ams-faq" title={dict.service.faq} />}>
          <Faq items={page.faq} />
        </EditorialSplit>
      </Section>

      {/* 13. consultation request */}
      <section id="ams-inquiry" aria-labelledby="ams-inquiry-title" className="scroll-mt-28 border-t border-line-subtle bg-surface-1 py-16 sm:py-24">
        <Container className="grid gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
          <div>
            <h2 id="ams-inquiry-title" className="t-h2">
              {page.cta.title}
            </h2>
            <p className="t-lead mt-4">{page.cta.lead}</p>
            <div className="mt-8 border-l-2 border-brand pl-5">
              <p className="font-semibold text-fg">{page.form.title}</p>
              <p className="mt-2 text-body-sm text-fg-muted">{page.form.lead}</p>
            </div>
            <ButtonLink href={href(routes.contact)} variant="ghost" className="mt-6">
              {page.cta.secondary}
            </ButtonLink>
          </div>
          <Suspense>
            <ContactForm {...formProps} initialService="ai_managed" />
          </Suspense>
        </Container>
      </section>
    </>
  );
}
