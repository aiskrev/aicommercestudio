import { notFound } from "next/navigation";

import { ProjectBriefView } from "@/components/brief/ProjectBriefView";
import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { PageHero, Section } from "@/components/ui/primitives";
import { getDictionary } from "@/i18n";
import { briefTexts } from "@/i18n/brief";
import { localizePath } from "@/i18n/config";
import { resolveLocale } from "@/lib/params";
import { routes } from "@/lib/routes";
import { buildMetadata } from "@/lib/seo";
import { siteFlags } from "@/lib/site-flags";
import { toolHrefs } from "@/lib/tools";

/** Rendered per request: the flag is read at runtime. The page holds nothing personal; the brief is read in the browser. */
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/[locale]/proektno-rezyume">) {
  const locale = await resolveLocale(params);
  const t = briefTexts[locale];
  return buildMetadata({ locale, title: t.metaTitle, description: t.metaDescription, path: routes.projectBrief, noindex: true });
}

export default async function ProjectBriefPage({ params }: PageProps<"/[locale]/proektno-rezyume">) {
  if (!siteFlags().projectBrief) notFound();
  const locale = await resolveLocale(params);
  const t = briefTexts[locale];
  const href = (path: string) => localizePath(locale, path);
  return (
    <>
      <Breadcrumbs items={[{ name: getDictionary(locale).common.home, path: href(routes.home) }, { name: t.eyebrow, path: href(routes.projectBrief) }]} />
      <PageHero eyebrow={t.eyebrow} title={t.title} lead={t.lead} />
      <Section size="wide">
        <ProjectBriefView locale={locale} toolHrefs={{ ...toolHrefs(locale), roi_comparison: toolHrefs(locale).roi ?? "", demo: href(routes.demoCentre), care: href(routes.carePlans), total_cost: href(routes.pricing) }} />
      </Section>
    </>
  );
}
