"use client";

import { onceValue } from "@/lib/once-value";
import { useServerSwitches } from "@/lib/server-switches";
import { NO_FLAGS, type SiteFlags } from "@/lib/site-flags";

/** One request per page load. While the answer is missing, slow or wrong, the page stays as the server made it. */
const store = onceValue<SiteFlags>(NO_FLAGS, async () => {
  const response = await fetch("/api/site-flags", { cache: "no-store" });
  if (!response.ok) throw new Error(String(response.status));
  const data: Partial<Record<keyof SiteFlags, unknown>> = await response.json();
  return Object.fromEntries(Object.keys(NO_FLAGS).map((key) => [key, data?.[key as keyof SiteFlags] === true])) as unknown as SiteFlags;
});

export const loadSiteFlags = store.load;
export const useSiteFlags = () => store.useValue(useServerSwitches().flags);

/** Test helper: forget the answer between tests, or set some of the switches. */
export function resetSiteFlags(value?: Partial<SiteFlags>) {
  store.reset(value && { ...NO_FLAGS, ...value });
}
