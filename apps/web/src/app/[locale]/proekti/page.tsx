import Link from "next/link";
import { notFound } from "next/navigation";

import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { JsonLd } from "@/components/seo/JsonLd";
import { PageHero, Section, SectionHeading } from "@/components/ui/primitives";
import { getContent } from "@/content";
import { localizePath } from "@/i18n/config";
import { getDictionary } from "@/i18n";
import { ownProjectTexts } from "@/i18n/own-projects";
import { publishedProjects } from "@/lib/own-projects";
import { resolveLocale } from "@/lib/params";
import { routes } from "@/lib/routes";
import { buildMetadata, collectionPageJsonLd } from "@/lib/seo";

import { OwnProjectList } from "./OwnProjects";

/** Rendered per request: the switch for the own projects is read at runtime. */
export const dynamic = "force-dynamic";

/**
 * Projects index. Client projects: only verified, client-approved case studies (see content/bg/editorial.ts). The
 * studio's own projects (docs/OWN_PROJECTS.md) are a separate, labelled list behind OWN_PROJECTS_ENABLED. While both are
 * empty the route returns 404, is not linked anywhere and is absent from the sitemap.
 */
export async function generateMetadata({ params }: PageProps<"/[locale]/proekti">) {
  const locale = await resolveLocale(params);
  const own = getContent(locale).caseStudies.length === 0 && publishedProjects().length > 0;
  const copy = own ? { title: ownProjectTexts[locale].title, description: ownProjectTexts[locale].metaDescription } : getDictionary(locale).ui.caseStudies;
  return buildMetadata({
    locale,
    title: copy.title,
    description: copy.description,
    path: routes.caseStudies,
  });
}

export default async function CaseStudiesPage({ params }: PageProps<"/[locale]/proekti">) {
  const locale = await resolveLocale(params);
  const { caseStudies } = getContent(locale);
  const own = publishedProjects();
  if (caseStudies.length === 0 && own.length === 0) notFound();
  const dict = getDictionary(locale);
  const t = ownProjectTexts[locale];
  const copy = caseStudies.length > 0 ? dict.ui.caseStudies : { ...t, description: t.metaDescription };
  const href = (path: string) => localizePath(locale, path);

  return (
    <>
      <Breadcrumbs
        items={[
          { name: dict.common.home, path: href(routes.home) },
          { name: copy.eyebrow, path: href(routes.caseStudies) },
        ]}
      />
      <JsonLd data={collectionPageJsonLd({ name: copy.title, description: copy.description, path: href(routes.caseStudies) }, locale)} />
      <PageHero eyebrow={copy.eyebrow} title={copy.title} lead={copy.lead} />
      {caseStudies.length > 0 && (
        <Section>
          <ul className="grid gap-5 md:grid-cols-2">
            {caseStudies.map((study) => (
              <li key={study.slug} className="card card-interactive relative p-6 sm:p-7">
                <p className="t-label">{study.client.industry}</p>
                <h2 className="t-h3-lg mt-3">
                  <Link
                    href={href(routes.caseStudy(study.slug))}
                    className="after:absolute after:inset-0 after:rounded-[inherit] focus-visible:outline-none"
                  >
                    {study.title}
                  </Link>
                </h2>
                <p className="mt-3 leading-relaxed text-fg-muted">{study.description}</p>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {own.length > 0 && (
        <Section>
          {caseStudies.length > 0 && <SectionHeading title={t.eyebrow} lead={t.lead} />}
          <OwnProjectList projects={own} locale={locale} />
        </Section>
      )}
    </>
  );
}
