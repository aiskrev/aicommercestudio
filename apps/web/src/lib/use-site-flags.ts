"use client";

import { useEffect, useState } from "react";

import { NO_FLAGS, type SiteFlags } from "@/lib/site-flags";

let cached: SiteFlags | undefined;
let pending: Promise<SiteFlags> | undefined;

/** One request per page load. While the answer is missing, slow or wrong, every optional part stays hidden. */
export function loadSiteFlags(): Promise<SiteFlags> {
  if (cached) return Promise.resolve(cached);
  if (typeof fetch !== "function") return Promise.resolve(NO_FLAGS);
  pending ??= fetch("/api/site-flags", { cache: "no-store" })
    .then((response) => (response.ok ? response.json() : {}))
    .then((data: Partial<Record<keyof SiteFlags, unknown>>) => {
      cached = Object.fromEntries(Object.keys(NO_FLAGS).map((key) => [key, data?.[key as keyof SiteFlags] === true])) as unknown as SiteFlags;
      return cached;
    })
    .catch(() => {
      pending = undefined; // try again on the next mount
      return NO_FLAGS;
    });
  return pending;
}

export function useSiteFlags(): SiteFlags {
  const [flags, setFlags] = useState(cached ?? NO_FLAGS);
  useEffect(() => {
    let active = true;
    void loadSiteFlags().then((value) => active && setFlags(value));
    return () => {
      active = false;
    };
  }, []);
  return flags;
}

/** Test helper: forget the answer, or pretend that only the named parts are on. */
export function resetSiteFlags(value?: Partial<SiteFlags>) {
  cached = value && { ...NO_FLAGS, ...value };
  pending = undefined;
}
