import Link from "next/link";
import { notFound } from "next/navigation";

import { Breadcrumbs } from "@/components/layout/Breadcrumbs";
import { ButtonLink, buttonClass, CheckList, PageHero, Section, SectionHeading } from "@/components/ui/primitives";
import { getContent } from "@/content";
import { localeMeta, localizePath } from "@/i18n/config";
import { getDictionary } from "@/i18n";
import { mobileRelease } from "@/lib/mobile-release";
import { resolveLocale } from "@/lib/params";
import { routes } from "@/lib/routes";
import { buildMetadata } from "@/lib/seo";

export async function generateMetadata({ params }: PageProps<"/[locale]/prilozhenie">) {
  const locale = await resolveLocale(params);
  const { appPage } = getContent(locale);
  return buildMetadata({ locale, title: appPage.metaTitle, description: appPage.metaDescription, path: routes.app, noindex: !mobileRelease });
}

export default async function AppPage({ params }: PageProps<"/[locale]/prilozhenie">) {
  const locale = await resolveLocale(params);
  if (!mobileRelease) notFound();
  const { appPage: page } = getContent(locale);
  const { android, iphone } = page;
  const dict = getDictionary(locale);
  const href = (path: string) => localizePath(locale, path);
  const { dateLocale } = localeMeta[locale];
  const megabytes = new Intl.NumberFormat(dateLocale, { maximumFractionDigits: 0 }).format(mobileRelease.bytes / 1_000_000);
  const date = new Intl.DateTimeFormat(dateLocale, { dateStyle: "long", timeZone: "UTC" }).format(new Date(mobileRelease.date));
  const facts = [
    [android.facts.version, mobileRelease.version],
    [android.facts.size, `${megabytes} MB`],
    [android.facts.needs, android.facts.needsValue],
    [android.facts.date, date],
  ];

  return (
    <>
      <Breadcrumbs
        items={[
          { name: dict.common.home, path: href(routes.home) },
          { name: page.navLabel, path: href(routes.app) },
        ]}
      />
      <PageHero eyebrow={page.eyebrow} title={page.title} lead={page.lead}>
        <div className="mt-8 flex flex-wrap gap-3">
          {/* Plain links: next/link does not scroll again to a #section that is already in the address. */}
          <a href="#android-title" className={buttonClass("primary", "lg")}>
            <span className="btn-label">{android.title}</span>
          </a>
          <a href="#iphone-title" className={buttonClass("secondary", "lg")}>
            <span className="btn-label">{iphone.title}</span>
          </a>
        </div>
        {/* A link to a section that no longer exists opens the page here. */}
        <p className="mt-5 text-body-sm text-fg-muted">
          {dict.common.moreQuestions}{" "}
          <Link href={href(routes.contact)} className="link inline-flex min-h-6 items-center">
            {dict.common.writeToUs}
          </Link>
        </p>
      </PageHero>

      <Section labelledBy="android-title">
        <SectionHeading id="android-title" title={android.title} lead={android.lead} />
        <div className="mt-8 grid gap-6 lg:grid-cols-2">
          <div className="card min-w-0 p-6 sm:p-8">
            <a href={mobileRelease.url} className={buttonClass("primary", "lg")} data-testid="app-download">
              <span className="btn-label">{android.download}</span>
            </a>
            <dl className="mt-6 grid gap-3">
              {facts.map(([name, value]) => (
                <div key={name} className="flex flex-wrap justify-between gap-x-6 border-b border-line-subtle pb-3">
                  <dt className="text-fg-muted">{name}</dt>
                  <dd className="text-fg">{value}</dd>
                </div>
              ))}
            </dl>
            <Link href={href(routes.privacy)} className="mt-6 inline-flex text-body-sm text-brand">
              {page.privacy}
            </Link>
          </div>
          <div className="card min-w-0 p-6 sm:p-8">
            <h3 className="t-h3-lg">{android.stepsTitle}</h3>
            <Steps items={android.steps} />
          </div>
          <div className="card min-w-0 p-6 sm:p-8">
            <h3 className="t-h3-lg">{android.notesTitle}</h3>
            <CheckList items={android.notes} className="mt-5" />
          </div>
          <div className="card min-w-0 p-6 sm:p-8">
            <h3 className="t-h3-lg">{android.verifyTitle}</h3>
            <p className="mt-2 text-fg-muted">{android.verifyText}</p>
            <dl className="mt-5 grid gap-4 text-body-sm">
              {[
                [android.fileSha, mobileRelease.sha256],
                [android.certSha, mobileRelease.certificateSha256],
              ].map(([name, value]) => (
                <div key={name}>
                  <dt className="text-fg-muted">{name}</dt>
                  <dd className="mt-1 break-all font-mono text-fg-secondary">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </Section>

      <Section labelledBy="iphone-title" tone="deep">
        <SectionHeading id="iphone-title" title={iphone.title} lead={iphone.lead} />
        <div className="card mt-8 max-w-3xl p-6 sm:p-8">
          <h3 className="t-h3-lg">{iphone.stepsTitle}</h3>
          <Steps items={iphone.steps} />
          <ButtonLink href={href(routes.tools)} variant="secondary" icon="arrowRight" className="mt-6">
            {iphone.tools}
          </ButtonLink>
        </div>
      </Section>
    </>
  );
}

function Steps({ items }: { items: string[] }) {
  return (
    <ol className="mt-5 grid list-decimal gap-3 pl-5 text-fg-secondary marker:text-brand">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ol>
  );
}
