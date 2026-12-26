import Link from "next/link";
import { notFound } from "next/navigation";

import { KineticHeading } from "@/components/motion/KineticHeading";
import { VeloraBackdrop } from "@/components/velora/VeloraBackdrop";
import { ArticleCard } from "@/components/editorial/ArticleCard";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { CatalogueOfferings, ManagedRelation } from "@/components/sections/Catalogue";
import { CtaBand } from "@/components/sections/CtaBand";
import { DomainHub } from "@/components/sections/DomainHub";
import { Faq } from "@/components/sections/Faq";
import { hasManagedFollowUp, OfferingPage } from "@/components/sections/OfferingPage";
import { ProcessSteps } from "@/components/home/ProcessSteps";
import { RelatedTools } from "@/components/home/ToolsPreview";
import { PriceTag } from "@/components/sections/PriceTag";
import { ServiceCard } from "@/components/sections/ServiceCard";
import { SeeExamples } from "@/components/sections/SeeExamples";
import { ServiceConcept } from "@/components/sections/ServiceConcept";
import { JsonLd } from "@/components/seo/JsonLd";
import { Icon } from "@/components/ui/Icon";
import { EditorialSplit } from "@/components/ui/patterns";
import {
  ButtonLink,
  CheckList,
  Container,
  Eyebrow,
  IconBadge,
  Section,
  SectionHeading,
} from "@/components/ui/primitives";
import { WorkshopCards } from "@/components/workshops/WorkshopCards";
import {
  articleByKey,
  domainByKey,
  domainRoutePaths,
  findDomain,
  findService,
  getContent,
  serviceByKey,
  serviceRoutePaths,
} from "@/content";
import type { DomainContent } from "@/content/types";
import { isLocale, type Locale, localizePath } from "@/i18n/config";
import { getDictionary } from "@/i18n";
import { domainDefinition, isDomainPublished, primaryDomainOf } from "@/lib/domains";
import { type CatalogueEntry, domainOfferings, getCatalogue, getCatalogueDetail } from "@/lib/catalogue";
import { resolveLocale } from "@/lib/params";
import { SERVICE_PRICES } from "@/lib/prices";
import { PROJECT_PACKAGES } from "@/lib/project-packages";
import { contactWithService, quoteWithService, routes } from "@/lib/routes";
import { buildMetadata, faqJsonLd, serviceJsonLd } from "@/lib/seo";
import { SERVICE_EXAMPLES } from "@/lib/service-examples";
import { SERVICE_TOOLS, toolHrefs, toolMinutes } from "@/lib/tools";
import { workshopLinks } from "@/lib/workshop-links";
import { workshopsForDomains } from "@/lib/workshops";

/**
 * Rendering (docs/SERVICE_CATALOGUE_ARCHITECTURE.md §9): the domain hubs and the existing service
 * pages are prerendered from the TypeScript content at build time, without the API. Entries that
 * exist only in the published catalogue (assessments, workshops, services created in the admin) are
 * rendered on first request and cached. Every page is regenerated at most every 300 s
 * (= CATALOGUE_REVALIDATE_SECONDS) or at once via POST /api/catalogue-revalidate. Unknown slugs are 404.
 */
export const dynamicParams = true;
export const revalidate = 300;

/** Published domain hub for this slug; domain and service slugs share the `/uslugi` namespace. */
function publishedDomain(locale: Parameters<typeof findDomain>[0], slug: string): DomainContent | undefined {
  const domain = findDomain(locale, slug);
  return domain && isDomainPublished(domain.key) ? domain : undefined;
}

// Services with a dedicated route (e.g. uslugi/ai-managed-services) are not rendered by this template.
// Published domain hubs (docs/SERVICE_TAXONOMY.md) are rendered here as well.
export async function generateStaticParams({ params }: { params: { locale: string } }) {
  const { locale } = params;
  if (!isLocale(locale)) return [];
  const { services, domains } = getContent(locale);
  // During `next build` the API is normally unreachable and this adds nothing; see lib/catalogue.ts.
  const { entries } = await getCatalogue(locale);
  return [
    ...services.filter((service) => !service.customPage).map((service) => ({ slug: service.slug })),
    ...domains.filter((domain) => isDomainPublished(domain.key)).map((domain) => ({ slug: domain.slug })),
    ...entries.filter((entry) => entry.origin === "catalogue").map((entry) => ({ slug: entry.slug })),
  ];
}

export async function generateMetadata({ params }: PageProps<"/[locale]/uslugi/[slug]">) {
  const locale = await resolveLocale(params);
  const { slug } = await params;
  const domain = publishedDomain(locale, slug);
  if (domain) {
    return buildMetadata({
      locale,
      title: domain.metaTitle,
      description: domain.metaDescription,
      path: domainRoutePaths(domain.key),
    });
  }
  const service = findService(locale, slug);
  if (service) {
    if (service.customPage) return {};
    return buildMetadata({
      locale,
      title: service.metaTitle,
      description: service.metaDescription,
      path: serviceRoutePaths(service.key),
    });
  }
  const entry = await getCatalogueDetail(locale, slug);
  if (!entry) return {};
  return buildMetadata({
    locale,
    title: entry.seo.title,
    description: entry.seo.description,
    path: { bg: routes.service(entry.alternateSlugs.bg), en: routes.service(entry.alternateSlugs.en) },
  });
}

export default async function ServicePage({ params }: PageProps<"/[locale]/uslugi/[slug]">) {
  const locale = await resolveLocale(params);
  const { slug } = await params;
  const dict = getDictionary(locale);
  const domain = publishedDomain(locale, slug);
  if (domain) return <DomainPage locale={locale} domain={domain} dict={dict} />;

  const service = findService(locale, slug);
  if (!service) {
    const entry = await getCatalogueDetail(locale, slug);
    // A slug of the other language never reaches this point: src/proxy.ts redirects it (lib/service-slugs.ts).
    if (!entry) notFound();
    return <OfferingPage entry={entry} locale={locale} dict={dict} />;
  }
  if (service.customPage) notFound();

  const { home, tools } = getContent(locale);
  const href = (path: string) => localizePath(locale, path);
  const path = href(routes.service(service.slug));
  const related = service.related.map((key) => serviceByKey(locale, key));
  const relatedArticles = service.relatedArticles
    .map((articleKey) => articleByKey(locale, articleKey))
    .filter((a): a is NonNullable<typeof a> => Boolean(a));
  const contactHref = href(contactWithService(service.key));
  const quoteHref = href(quoteWithService(service.key));
  const firstPackage = PROJECT_PACKAGES.find((item) => item.service === service.key);
  const packagesLabel = getContent(locale).projectPackages.navLabel;
  const parentDomain = primaryDomainOf(service.key);
  const parent = parentDomain?.published ? domainByKey(locale, parentDomain.key) : undefined;
  const offerings = parentDomain ? domainOfferings((await getCatalogue(locale)).entries, parentDomain.key) : [];
  const managedFollowUp = parentDomain ? hasManagedFollowUp(parentDomain.key) && service.key !== "ai_managed" : false;
  const { workshops } = getContent(locale);
  const serviceWorkshops = parentDomain ? workshopLinks(locale, workshopsForDomains([parentDomain.key])) : [];

  return (
    <>
      <JsonLd
        data={[
          serviceJsonLd(
            { title: service.title, metaDescription: service.metaDescription, path, type: service.shortTitle },
            locale,
          ),
          faqJsonLd(service.faqs),
        ]}
      />
      <Breadcrumbs
        items={[
          { name: dict.common.home, path: href(routes.home) },
          { name: dict.nav.services, path: href(routes.services) },
          ...(parent ? [{ name: parent.name, path: href(routes.service(parent.slug)) }] : []),
          { name: service.shortTitle, path },
        ]}
      />

      {/* ------------------------------------------------------------ hero */}
      <div className="relative overflow-hidden border-b border-line-subtle">
        <VeloraBackdrop />
        <Container className="relative grid gap-12 pb-14 pt-10 sm:pb-16 sm:pt-12 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:items-center lg:pb-20">
          <div>
            <div className="fc-enter flex items-center gap-3 [--i:0]">
              <IconBadge name={service.icon} />
              <Eyebrow>{service.shortTitle}</Eyebrow>
            </div>
            <KineticHeading title={service.title} className="fc-rise t-h1 mt-6 [--i:1]" />
            <p className="fc-rise t-lead mt-6 max-w-2xl [--i:2]">{service.intro}</p>
            <div className="fc-rise mt-8 flex flex-col gap-3 sm:flex-row [--i:3]">
              <ButtonLink href={quoteHref} size="lg" icon="arrowRight">
                {dict.common.requestQuote}
              </ButtonLink>
              <ButtonLink href={href(routes.services)} size="lg" variant="secondary">
                {dict.common.allServices}
              </ButtonLink>
            </div>
          </div>
          <div className="fc-enter min-w-0 [--i:4]">
            <ServiceConcept service={service.key} steps={service.workflow} label={dict.service.conceptLabel} />
          </div>
        </Container>

        {/* summary strip */}
        <Container className="relative pb-10">
          <dl
            aria-label={dict.service.summaryTitle}
            className="grid gap-px overflow-hidden rounded-[var(--radius-lg)] border border-line-subtle bg-line-subtle md:grid-cols-2 xl:grid-cols-4"
          >
            <div className="bg-surface-1 p-5">
              <dt className="t-label">{dict.prices.label}</dt>
              <dd className="mt-2">
                <PriceTag locale={locale} price={SERVICE_PRICES[service.key]} testId="service-price" />
                {firstPackage && (
                  <Link href={`${href(routes.projectPackages)}#${firstPackage.key}`} className="link mt-2 inline-block text-body-sm" data-testid="service-packages-link">
                    {packagesLabel}
                  </Link>
                )}
              </dd>
            </div>
            <div className="bg-surface-1 p-5">
              <dt className="t-label">{dict.service.engagement}</dt>
              <dd className="mt-2 flex flex-wrap gap-2">
                {service.engagement.map((model) => (
                  <span key={model} className="badge badge-accent">
                    {model}
                  </span>
                ))}
              </dd>
            </div>
            <div className="bg-surface-1 p-5">
              <dt className="t-label">{dict.service.deliverables}</dt>
              <dd className="mt-2 text-body-sm text-fg-secondary">{service.deliverables[0]}</dd>
            </div>
            <div className="bg-surface-1 p-5">
              <dt className="t-label">{dict.service.firstStepLabel}</dt>
              <dd className="mt-2 text-body-sm text-fg-secondary">{dict.service.firstStep}</dd>
            </div>
          </dl>
          <p className="mt-3 text-xs text-fg-subtle" data-testid="price-note">
            {dict.prices.note}
          </p>
        </Container>
      </div>

      {/* ------------------------------------------------------------ customer problems (editorial list) */}
      <Section labelledBy="problems-title">
        <EditorialSplit
          aside={<SectionHeading id="problems-title" eyebrow={dict.service.problemsEyebrow} title={service.headings.problems} />}
        >
          <ul className="border-t border-line-subtle">
            {service.signals.map((signal) => (
              <li key={signal} className="flex items-start gap-4 border-b border-line-subtle py-5">
                <Icon name="alert" className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
                <p className="text-lead-sm leading-relaxed text-fg-secondary">{signal}</p>
              </li>
            ))}
          </ul>
        </EditorialSplit>
      </Section>

      {/* ------------------------------------------------------------ solution approach */}
      <Section labelledBy="approach-title" tone="light">
        <SectionHeading id="approach-title" eyebrow={dict.service.approachEyebrow} title={dict.service.approachTitle} />
        <ol className="mt-12 grid gap-6 md:grid-cols-3">
          {service.approach.map((step, index) => (
            <li key={step.title} className="min-w-0 border-t border-brand/40 pt-6">
              <span className="t-index" aria-hidden="true">
                {String(index + 1).padStart(2, "0")}
              </span>
              <h3 className="t-h3 mt-3">{step.title}</h3>
              <p className="mt-2 leading-relaxed text-fg-muted">{step.description}</p>
            </li>
          ))}
        </ol>
      </Section>

      {/* ------------------------------------------------------------ capabilities (two-column index) */}
      <Section labelledBy="capabilities-title">
        <SectionHeading id="capabilities-title" eyebrow={service.shortTitle} title={service.headings.capabilities} />
        <ol className="mt-12 grid gap-x-12 md:grid-cols-2">
          {service.capabilities.map((capability, index) => (
            <li key={capability.title} className="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-3 border-t border-line-subtle py-6">
              <span className="font-mono text-sm text-brand" aria-hidden="true">
                {String(index + 1).padStart(2, "0")}
              </span>
              <div>
                <h3 className="t-h3">{capability.title}</h3>
                <p className="mt-1.5 leading-relaxed text-fg-muted">{capability.description}</p>
              </div>
            </li>
          ))}
        </ol>
      </Section>

      {/* ------------------------------------------------------------ use cases */}
      <Section labelledBy="use-cases-title" tone="deep">
        <SectionHeading
          id="use-cases-title"
          eyebrow={dict.service.useCasesEyebrow}
          title={dict.service.useCasesTitle}
          lead={dict.service.useCasesNote}
        />
        <ul className="mt-12 grid gap-4 md:grid-cols-3">
          {service.useCases.map((useCase) => (
            <li key={useCase.title} className="card flex flex-col p-6">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-brand-2/40 text-brand-2" aria-hidden="true">
                <Icon name="target" className="h-4.5 w-4.5" />
              </span>
              <h3 className="t-h3 mt-4">{useCase.title}</h3>
              <p className="mt-2 leading-relaxed text-fg-muted">{useCase.description}</p>
            </li>
          ))}
        </ul>
        <SeeExamples locale={locale} examples={SERVICE_EXAMPLES[service.key]} id="service-examples-title" />
      </Section>

      {/* ------------------------------------------------------------ technical checks */}
      <Section labelledBy="checks-title" tone="raised">
        <SectionHeading id="checks-title" eyebrow={dict.service.checksEyebrow} title={service.headings.checks} />
        <ul className="mt-12 grid gap-px overflow-hidden rounded-[var(--radius-lg)] border border-line-subtle bg-line-subtle md:grid-cols-2">
          {service.checks.map((check) => (
            <li key={check.title} className="flex gap-4 bg-surface-1 p-6">
              <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-surface-2 text-brand" aria-hidden="true">
                <Icon name="check" className="h-4 w-4" />
              </span>
              <div>
                <h3 className="t-h3">{check.title}</h3>
                <p className="mt-1.5 leading-relaxed text-fg-muted">{check.description}</p>
              </div>
            </li>
          ))}
        </ul>
      </Section>

      {service.limitations && service.acceptance && (
        <Section labelledBy="terms-title">
          <div className="grid gap-6 lg:grid-cols-2">
            <div className="card p-6 sm:p-8">
              <h2 id="terms-title" className="t-h2 text-2xl sm:text-3xl">
                {dict.service.limitationsTitle}
              </h2>
              <CheckList items={service.limitations} className="mt-6" />
            </div>
            <div className="card p-6 sm:p-8">
              <h2 className="t-h2 text-2xl sm:text-3xl">{dict.service.acceptanceTitle}</h2>
              <CheckList items={service.acceptance} className="mt-6" />
              {service.aftercare && (
                <>
                  <h3 className="t-h3 mt-8">{dict.service.aftercareTitle}</h3>
                  <p className="mt-2 text-fg-muted">{service.aftercare}</p>
                </>
              )}
            </div>
          </div>
        </Section>
      )}

      {/* ------------------------------------------------------------ deliverables + engagement */}
      <Section labelledBy="deliverables-title" alt>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
          <div className="card p-6 sm:p-8">
            <h2 id="deliverables-title" className="t-h2 text-2xl sm:text-3xl">
              {service.headings.deliverables}
            </h2>
            <CheckList items={service.deliverables} className="mt-6" />
          </div>
          <div className="card card-accent p-6 sm:p-8">
            <h2 className="t-h2 text-2xl sm:text-3xl">{dict.service.engagement}</h2>
            <ul className="mt-6 grid gap-3">
              {service.engagement.map((model) => (
                <li key={model} className="flex items-center gap-3 rounded-[var(--radius-md)] border border-line-subtle bg-surface-page px-4 py-3.5 text-fg-secondary">
                  <Icon name="layers" className="h-5 w-5 shrink-0 text-brand" />
                  {model}
                </li>
              ))}
            </ul>
            <p className="mt-4 text-sm text-fg-muted">{dict.service.pricingNote}</p>
            <ButtonLink href={quoteHref} icon="arrowRight" className="mt-6 w-full sm:w-auto">
              {dict.common.requestQuote}
            </ButtonLink>
          </div>
        </div>
      </Section>

      {/* ------------------------------------------------------------ catalogue cross-links (only when there is something to link) */}
      {(offerings.length > 0 || managedFollowUp) && (
        <Section labelledBy={offerings.length > 0 ? "service-offerings-title" : undefined}>
          <div className="grid gap-10">
            {offerings.length > 0 && (
              <CatalogueOfferings
                id="service-offerings-title"
                entries={offerings}
                hrefFor={(entry) => href(routes.service(entry.slug))}
                locale={locale}
                labels={dict.catalogue}
                statusLabels={dict.domain.status}
                contactHref={contactHref}
              />
            )}
            {managedFollowUp && (
              <ManagedRelation href={href(routes.service(serviceByKey(locale, "ai_managed").slug))} labels={dict.catalogue} />
            )}
          </div>
        </Section>
      )}

      {/* ------------------------------------------------------------ workshops & advisory of the parent domain */}
      {serviceWorkshops.length > 0 && (
        <Section labelledBy="service-workshops-title" tone="raised">
          <SectionHeading
            id="service-workshops-title"
            size="sm"
            title={workshops.section.title}
            lead={workshops.section.lead}
            action={
              <Link href={href(routes.workshops)} className="link text-sm">
                {workshops.section.all} →
              </Link>
            }
          />
          <WorkshopCards items={serviceWorkshops} customLabel={workshops.page.custom} className="mt-6" testId="service-workshops" />
        </Section>
      )}

      {/* ------------------------------------------------------------ process */}
      <Section labelledBy="service-process-title">
        <EditorialSplit
          sticky
          aside={
            <>
              <SectionHeading id="service-process-title" eyebrow={home.process.eyebrow} title={service.headings.workflow} />
              <ButtonLink href={href(routes.process)} variant="ghost" icon="arrowRight" className="mt-6">
                {dict.service.fullProcess}
              </ButtonLink>
              <div className="panel mt-10 p-6">
                <h3 className="t-h3">{dict.service.inputsTitle}</h3>
                <CheckList items={service.inputs} className="mt-4" />
              </div>
            </>
          }
        >
          <ProcessSteps steps={service.workflow} />
        </EditorialSplit>
      </Section>

      {/* ------------------------------------------------------------ FAQ */}
      <Section labelledBy="service-faq-title" alt>
        <EditorialSplit aside={<SectionHeading id="service-faq-title" eyebrow={service.shortTitle} title={dict.service.faq} />}>
          <Faq items={service.faqs} />
        </EditorialSplit>
        <div className="mt-14 border-t border-line-subtle pt-12 empty:hidden">
          <RelatedTools
            catalog={tools}
            hrefs={toolHrefs(locale)}
            minutes={toolMinutes()}
            keys={SERVICE_TOOLS[service.key]}
            id="service-tools-title"
          />
        </div>
      </Section>

      {/* ------------------------------------------------------------ related articles */}
      {relatedArticles.length > 0 && (
        <Section labelledBy="service-articles-title">
          <SectionHeading id="service-articles-title" size="sm" title={dict.editorial.servicesArticles} />
          <ul className="mt-8 grid gap-5 md:grid-cols-2">
            {relatedArticles.map((article) => (
              <li key={article.slug}>
                <ArticleCard
                  article={article}
                  href={href(routes.article(article.slug))}
                  locale={locale}
                  labels={{ minutesRead: dict.common.minutesRead, readArticle: dict.common.readArticle }}
                  headingLevel={3}
                />
              </li>
            ))}
          </ul>
        </Section>
      )}

      {/* ------------------------------------------------------------ related services */}
      <Section labelledBy="related-title" alt>
        <h2 id="related-title" className="t-h2 text-2xl sm:text-3xl">
          {dict.service.related}
        </h2>
        <ul className="mt-8 grid gap-5 md:grid-cols-3">
          {related.map((item) => (
            <li key={item.key}>
              <ServiceCard service={item} href={href(routes.service(item.slug))} cta={dict.common.learnMore} showCapabilities={false} />
            </li>
          ))}
        </ul>
      </Section>

      <CtaBand
        title={dict.service.ctaTitle}
        lead={dict.service.ctaLead}
        primary={{ href: contactHref, label: dict.nav.cta }}
        points={dict.cta.points}
      />
    </>
  );
}

async function DomainPage({ locale, domain, dict }: { locale: Locale; domain: DomainContent; dict: ReturnType<typeof getDictionary> }) {
  const href = (path: string) => localizePath(locale, path);
  const path = href(routes.service(domain.slug));
  const offerings = domainOfferings((await getCatalogue(locale)).entries, domain.key);
  return (
    <>
      <JsonLd
        data={serviceJsonLd({ title: domain.name, metaDescription: domain.metaDescription, path, type: domain.name }, locale)}
      />
      <Breadcrumbs
        items={[
          { name: dict.common.home, path: href(routes.home) },
          { name: dict.nav.services, path: href(routes.services) },
          { name: domain.name, path },
        ]}
      />
      <DomainHub
        locale={locale}
        domain={domain}
        definition={domainDefinition(domain.key)}
        dict={dict}
        // The catalogue's "nothing published yet" state would contradict the hub's workshop section:
        // show the block only with published entries, or when the domain has no workshop at all.
        offerings={
          offerings.length === 0 && workshopsForDomains([domain.key]).length > 0 ? undefined : (
            <CatalogueOfferings
              id="domain-offerings-title"
              entries={offerings}
              hrefFor={(entry: CatalogueEntry) => href(routes.service(entry.slug))}
              locale={locale}
              labels={dict.catalogue}
              statusLabels={dict.domain.status}
              contactHref={href(contactWithService(domainDefinition(domain.key).contactService))}
            />
          )
        }
      />
    </>
  );
}
