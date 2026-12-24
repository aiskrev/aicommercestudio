import type { Locale } from "@/core/content";

const tag = (locale: Locale) => (locale === "en" ? "en-IE" : "bg-BG");
/** −0 would be printed as "-0". */
const clean = (value: number, digits: number) => (Math.abs(value) < 0.5 / 10 ** digits ? 0 : value);

export function formatEur(value: number, locale: Locale): string {
  return new Intl.NumberFormat(tag(locale), { style: "currency", currency: "EUR", maximumFractionDigits: 0, minimumFractionDigits: 0 }).format(clean(value, 0));
}

export function formatNumber(value: number, locale: Locale, digits = 1): string {
  return new Intl.NumberFormat(tag(locale), { maximumFractionDigits: digits }).format(clean(value, digits));
}

export function formatDate(value: number, locale: Locale): string {
  return new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "bg-BG", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(value));
}
