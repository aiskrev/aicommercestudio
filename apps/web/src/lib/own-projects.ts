import type { StaticImageData } from "next/image";

import { OWN_PROJECTS } from "@/content/own-projects";
import type { ServiceKey } from "@/content/types";
import { type Locale, localeMeta, localizePath, locales } from "@/i18n/config";
import { routes } from "@/lib/routes";
import { organizationId } from "@/lib/seo";
import { absoluteUrl } from "@/lib/site";
import { siteFlags } from "@/lib/site-flags";

/**
 * The studio's own projects at /proekti (docs/OWN_PROJECTS.md). They are never client work: client projects stay in
 * `content/<locale>/editorial.ts` with their own rules (consent, verification). Server only: a draft must not reach the
 * browser, so no client component may import this file or the content behind it.
 */

/** Where a visitor can check a statement: a page of this site or a public address elsewhere. */
export type Proof = { path: string } | { url: string };

export interface ProjectFigure {
  value: Record<Locale, string>;
  metric: Record<Locale, string>;
  /** How it was counted, so that anyone can repeat it. */
  method: Record<Locale, string>;
  /** Day of the measurement, YYYY-MM-DD. */
  date: string;
  source: Proof;
}

export interface ProjectText {
  title: string;
  summary: string;
  problem: string;
  constraints: string[];
  options: { title: string; text: string; chosen?: boolean }[];
  why: string[];
  verify: string[];
  /** What cannot be shown yet, said openly on the page. */
  notShown: string[];
}

export interface OwnProject {
  slug: string;
  /** Always the studio's own work; there is no value for a client. */
  kind: "own_product" | "technical_demo";
  status: "draft" | "published";
  service: ServiceKey;
  text: Record<Locale, ProjectText> | null;
  built: { text: Record<Locale, string>; proof: Proof }[];
  figures: ProjectFigure[];
  shots: { image: Record<Locale, StaticImageData>; alt: Record<Locale, string>; date: string; device: "desktop" | "mobile" }[];
  /** Facts still needed before a draft can be published. Never shown on the site. */
  missing: string[];
}

const filled = (value: Record<Locale, string>) => locales.every((locale) => value[locale]?.trim());
const checkable = (proof: Proof) => ("path" in proof ? proof.path.startsWith("/") : proof.url.startsWith("https://"));

/** Everything a story needs before it may be shown. An empty list means that nothing is missing. */
export function problems(project: OwnProject): string[] {
  const found = [...project.missing];
  if (project.status !== "published") found.push("status is draft");
  if (!project.text || !locales.every((locale) => project.text![locale]?.title && project.text![locale].problem && project.text![locale].verify.length > 0)) found.push("text in both languages");
  if (project.built.length === 0) found.push("at least one built part");
  for (const item of project.built) if (!filled(item.text) || !checkable(item.proof)) found.push(`proof for: ${item.text.bg}`);
  for (const figure of project.figures) {
    if (!filled(figure.value) || !filled(figure.metric) || !filled(figure.method) || !/^\d{4}-\d{2}-\d{2}$/.test(figure.date) || !checkable(figure.source)) found.push(`date, method and source for: ${figure.metric.bg}`);
  }
  for (const device of ["desktop", "mobile"] as const) if (!project.shots.some((shot) => shot.device === device && filled(shot.alt))) found.push(`${device} screenshot with a description`);
  return found;
}

/** The stories that may be shown, whatever the switch says. */
export const publishable = (projects: readonly OwnProject[]) => projects.filter((project) => problems(project).length === 0) as (OwnProject & { text: Record<Locale, ProjectText> })[];

/** What the pages, the structured data and the sitemap use: nothing while the switch is off, and never a draft. */
export const publishedProjects = () => (siteFlags().ownProjects ? publishable(OWN_PROJECTS) : []);

export const proofHref = (proof: Proof, locale: Locale) => ("path" in proof ? localizePath(locale, proof.path) : proof.url);

export function ownProjectJsonLd(project: OwnProject & { text: Record<Locale, ProjectText> }, locale: Locale) {
  return {
    "@context": "https://schema.org",
    "@type": "CreativeWork",
    name: project.text[locale].title,
    description: project.text[locale].summary,
    url: absoluteUrl(localizePath(locale, routes.caseStudy(project.slug))),
    inLanguage: localeMeta[locale].htmlLang,
    creator: { "@id": organizationId },
  };
}
