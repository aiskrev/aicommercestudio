import bg from "./generated/content.bg.json";
import en from "./generated/content.en.json";
import publicData from "./generated/public.json";
import type { ServiceKey } from "./generated/types";

export type Locale = "bg" | "en";
export const LOCALES: readonly Locale[] = ["bg", "en"];
export type SiteContent = typeof bg;

const content: Record<Locale, SiteContent> = { bg, en: en as unknown as SiteContent };

/** Approved website content (services, tools, privacy), generated from apps/web. */
export const siteContent = (locale: Locale): SiteContent => content[locale];

export const service = (locale: Locale, key: ServiceKey) => siteContent(locale).services.find((s) => s.key === key)!;
export const serviceKeys = bg.services.map((s) => s.key as ServiceKey);
export { publicData };

/** Replaces {name} placeholders. */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}
