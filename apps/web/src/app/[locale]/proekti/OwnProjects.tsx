import Image from "next/image";
import Link from "next/link";

import { CaseStudyLayout } from "@/components/ui/patterns";
import { ButtonLink, CheckList } from "@/components/ui/primitives";
import { serviceByKey } from "@/content";
import { type Locale, localizePath } from "@/i18n/config";
import { ownProjectTexts } from "@/i18n/own-projects";
import { formatDate } from "@/lib/format";
import { proofHref, type Proof, type publishedProjects } from "@/lib/own-projects";
import { contactWithService, routes } from "@/lib/routes";

type Published = ReturnType<typeof publishedProjects>[number];

function Check({ proof, locale, about }: { proof: Proof; locale: Locale; about: string }) {
  const href = proofHref(proof, locale);
  const label = (
    <>
      {ownProjectTexts[locale].check}
      <span className="sr-only">: {about}</span>
    </>
  );
  const className = "link inline-flex min-h-6 items-center text-sm";
  return "path" in proof ? (
    <Link href={href} className={className}>
      {label}
    </Link>
  ) : (
    <a href={href} className={className} rel="noopener">
      {label}
    </a>
  );
}

/** The list at /proekti: each card says that the project is the studio's own. */
export function OwnProjectList({ projects, locale }: { projects: Published[]; locale: Locale }) {
  const t = ownProjectTexts[locale];
  return (
    <ul className="grid gap-5 md:grid-cols-2" data-testid="own-projects">
      {projects.map((project) => (
        <li key={project.slug} className="card overflow-hidden">
          <Image src={project.shots[0].image[locale]} alt="" placeholder="blur" sizes="(min-width: 768px) 50vw, 100vw" className="h-auto w-full border-b border-line-subtle" />
          <div className="p-6 sm:p-7">
            <span className="badge badge-accent" data-testid="own-project-kind">
              {t.kinds[project.kind]}
            </span>
            <h2 className="t-h3-lg mt-3">{project.text[locale].title}</h2>
            <p className="mt-3 leading-relaxed text-fg-muted">{project.text[locale].summary}</p>
            <ButtonLink href={localizePath(locale, routes.caseStudy(project.slug))} variant="secondary" icon="arrowRight" className="mt-5">
              {t.read}
            </ButtonLink>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function OwnProjectStory({ project, locale }: { project: Published; locale: Locale }) {
  const t = ownProjectTexts[locale];
  const text = project.text[locale];
  const service = serviceByKey(locale, project.service);
  const list = (items: string[]) => (
    <ul className="grid list-disc gap-2 pl-5 leading-relaxed text-fg-secondary">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
  return (
    <CaseStudyLayout
      facts={[
        { label: t.kind, value: <span data-testid="own-project-kind">{t.kinds[project.kind]}</span> },
        {
          label: t.service,
          value: (
            <Link href={localizePath(locale, routes.service(service.slug))} className="link">
              {service.shortTitle}
            </Link>
          ),
        },
      ]}
      chapters={[
        { id: "own-problem", title: t.problem, children: <p className="measure text-lg leading-relaxed text-fg-secondary">{text.problem}</p> },
        { id: "own-constraints", title: t.constraints, children: list(text.constraints) },
        {
          id: "own-options",
          title: t.options,
          children: (
            <ul className="grid gap-4">
              {text.options.map((option) => (
                <li key={option.title} className="card p-5">
                  <h3 className="flex flex-wrap items-center gap-2 font-medium">
                    {option.title}
                    {option.chosen && <span className="badge badge-success">{t.chosen}</span>}
                  </h3>
                  <p className="mt-2 text-body-sm leading-relaxed text-fg-muted">{option.text}</p>
                </li>
              ))}
            </ul>
          ),
        },
        {
          id: "own-built",
          title: t.built,
          children: (
            <ul className="grid gap-3" data-testid="own-built">
              {project.built.map((item) => (
                <li key={item.text.bg} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-line-subtle pb-3">
                  <span className="min-w-0 text-fg-secondary">{item.text[locale]}</span>
                  <Check proof={item.proof} locale={locale} about={item.text[locale]} />
                </li>
              ))}
            </ul>
          ),
        },
        {
          id: "own-shots",
          title: t.shots,
          children: (
            <div className="grid items-start gap-6 sm:grid-cols-[minmax(0,2.4fr)_minmax(0,1fr)]">
              {project.shots.map((shot) => (
                <figure key={shot.device} className="min-w-0">
                  <Image src={shot.image[locale]} alt={shot.alt[locale]} placeholder="blur" sizes={shot.device === "desktop" ? "(min-width: 640px) 45vw, 100vw" : "(min-width: 640px) 18vw, 100vw"} className="h-auto w-full rounded-[var(--radius-lg)] border border-line-subtle" />
                  <figcaption className="mt-2 text-body-sm text-fg-muted">
                    {t.shotDate} {formatDate(shot.date, locale)}
                  </figcaption>
                </figure>
              ))}
            </div>
          ),
        },
        { id: "own-why", title: t.why, children: <CheckList items={text.why} /> },
        {
          id: "own-figures",
          title: t.figures,
          children: (
            <ul className="grid gap-px overflow-hidden rounded-[var(--radius-lg)] border border-line-subtle bg-line-subtle sm:grid-cols-2" data-testid="own-figures">
              {project.figures.map((figure) => (
                <li key={figure.metric.bg} className="bg-surface-1 p-5">
                  <p className="font-display text-2xl font-bold tracking-[-0.02em] text-fg">{figure.value[locale]}</p>
                  <p className="mt-1 font-medium text-fg-secondary">{figure.metric[locale]}</p>
                  <p className="mt-3 text-body-sm text-fg-muted">
                    <time dateTime={figure.date}>{formatDate(figure.date, locale)}</time>, {figure.method[locale]}
                  </p>
                  <Check proof={figure.source} locale={locale} about={figure.metric[locale]} />
                </li>
              ))}
            </ul>
          ),
        },
        { id: "own-verify", title: t.verify, children: list(text.verify) },
        { id: "own-not-shown", title: t.notShown, children: list(text.notShown) },
        {
          id: "own-contact",
          title: t.contact,
          children: (
            <>
              <p className="text-fg-secondary">{t.contactLead}</p>
              <ButtonLink href={localizePath(locale, contactWithService(project.service))} icon="arrowRight" className="mt-5">
                {t.contact}
              </ButtonLink>
            </>
          ),
        },
      ]}
    />
  );
}
