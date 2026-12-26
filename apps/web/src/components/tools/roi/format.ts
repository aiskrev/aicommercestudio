import type { Locale } from "@/i18n/config";

const tag = (locale: Locale) => (locale === "en" ? "en-IE" : "bg-BG");

export function formatEur(value: number, locale: Locale, digits = 0, maxDigits = digits): string {
  return new Intl.NumberFormat(tag(locale), { style: "currency", currency: "EUR", minimumFractionDigits: digits, maximumFractionDigits: maxDigits }).format(value);
}

export function formatNumber(value: number, locale: Locale, digits = 1): string {
  return new Intl.NumberFormat(tag(locale), { maximumFractionDigits: digits }).format(value);
}

/** A difference always carries its sign; a value that rounds to zero has none. */
export const signed = (value: number, text: (absolute: number) => string, digits = 0): string => {
  // Rounded without the sign: Math.round would turn −87.5 into −87 but 87.5 into 88.
  const absolute = Math.round(Math.abs(value) * 10 ** digits) / 10 ** digits;
  return `${absolute === 0 ? "" : value > 0 ? "+" : "−"}${text(absolute)}`;
};
