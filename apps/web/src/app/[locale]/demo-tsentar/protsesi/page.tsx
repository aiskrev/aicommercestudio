import { notFound } from "next/navigation";

import { FlowRunner } from "@/components/demo/FlowRunner";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { CtaBand } from "@/components/sections/CtaBand";
import { JsonLd } from "@/components/seo/JsonLd";
import { PageHero, Section } from "@/components/ui/primitives";
import { getContent, serviceByKey } from "@/content";
import type { ServiceKey } from "@/content/types";
import { getDictionary } from "@/i18n";
import { localizePath } from "@/i18n/config";
import { demoFlowTexts } from "@/i18n/demo-flows";
import { DEMO_FLOW_KEYS, type DemoFlowKey } from "@/lib/demo-flow-keys";
import manifest from "@/lib/demo-flows.json";
import { resolveLocale } from "@/lib/params";
import { contactWithService, routes } from "@/lib/routes";
import { buildMetadata, collectionPageJsonLd } from "@/lib/seo";
import { siteFlags } from "@/lib/site-flags";

/** Rendered per request: the switch is read at runtime and the page does not exist while it is off. */
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/[locale]/demo-tsentar/protsesi">) {
  const locale = await resolveLocale(params);
  if (!siteFlags().demoFlows) return {};
  const t = demoFlowTexts[locale];
  return buildMetadata({ locale, title: t.metaTitle, description: t.metaDescription, path: routes.demoFlows });
}

export default async function DemoFlowsPage({ params }: PageProps<"/[locale]/demo-tsentar/protsesi">) {
  if (!siteFlags().demoFlows) notFound();
  const locale = await resolveLocale(params);
  const t = demoFlowTexts[locale];
  const centre = getContent(locale).demoCentre;
  const href = (path: string) => localizePath(locale, path);
  const links = Object.fromEntries(
    DEMO_FLOW_KEYS.map((key) => {
      const service = manifest.flows[key].service as ServiceKey;
      return [key, { service: href(routes.service(serviceByKey(locale, service).slug)), contact: href(contactWithService(service)) }];
    }),
  ) as Record<DemoFlowKey, { service: string; contact: string }>;
  return (
    <>
      <JsonLd data={collectionPageJsonLd({ name: t.title, description: t.metaDescription, path: href(routes.demoFlows) }, locale)} />
      <Breadcrumbs
        items={[
          { name: getDictionary(locale).common.home, path: href(routes.home) },
          { name: centre.title, path: href(routes.demoCentre) },
          { name: t.title, path: href(routes.demoFlows) },
        ]}
      />
      <PageHero eyebrow={t.eyebrow} title={t.title} lead={t.lead} />
      <Section size="wide">
        <FlowRunner locale={locale} links={links} />
      </Section>
      <CtaBand title={centre.ctaTitle} lead={centre.ctaLead} primary={{ href: href(routes.contact), label: centre.ctaPrimary }} secondary={{ href: href(routes.demoCentre), label: centre.title }} />
    </>
  );
}
