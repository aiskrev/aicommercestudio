import type { Locale } from "@/core/content";
import { type UiText, bg } from "@/i18n/bg";
import { en } from "@/i18n/en";

const texts: Record<Locale, UiText> = { bg, en };
export const uiText = (locale: Locale): UiText => texts[locale];
export type { UiText };
