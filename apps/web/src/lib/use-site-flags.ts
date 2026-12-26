"use client";

import { onceValue } from "@/lib/once-value";
import { NO_FLAGS, type SiteFlags } from "@/lib/site-flags";

/** One request per page load. While the answer is missing, slow or wrong, every optional part stays hidden. */
const store = onceValue<SiteFlags>(NO_FLAGS, async () => {
  const response = await fetch("/api/site-flags", { cache: "no-store" });
  const data: Partial<Record<keyof SiteFlags, unknown>> = response.ok ? await response.json() : {};
  return Object.fromEntries(Object.keys(NO_FLAGS).map((key) => [key, data?.[key as keyof SiteFlags] === true])) as unknown as SiteFlags;
});

export const loadSiteFlags = store.load;
export const useSiteFlags = store.useValue;

/** Test helper: forget the answer between tests, or set some of the switches. */
export function resetSiteFlags(value?: Partial<SiteFlags>) {
  store.reset(value && { ...NO_FLAGS, ...value });
}
