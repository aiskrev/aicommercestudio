"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

import { type Brief, EMPTY_BRIEF, isEmptyBrief, readBrief } from "@/lib/project-brief";
import type { BriefSpec } from "@/lib/project-brief-spec";

/**
 * The browser copy of the brief: this tab only (sessionStorage), gone when the tab is closed and after 12 hours, and
 * cleared after a successful enquiry. When storage is unavailable it lives in memory until the page is left.
 */
export const BRIEF_STORAGE_KEY = "acs:brief:v1";
export const BRIEF_MAX_AGE_MS = 12 * 60 * 60 * 1000;

let specPromise: Promise<BriefSpec> | undefined;
/** The contract is loaded only when a visitor uses the brief. A failed load is forgotten, so that the next use asks again. */
export function loadBriefSpec(): Promise<BriefSpec> {
  specPromise ??= import("@/lib/project-brief-spec.json").then(
    (module) => module.default as unknown as BriefSpec,
    (error: unknown) => {
      specPromise = undefined;
      throw error;
    },
  );
  return specPromise;
}

let brief: Brief | undefined;
/** Set when the browser refused to store: the page says so instead of losing the result silently. */
let memoryOnly = false;
const listeners = new Set<() => void>();

function read(spec: BriefSpec): Brief {
  try {
    const raw = window.sessionStorage.getItem(BRIEF_STORAGE_KEY);
    if (!raw) return EMPTY_BRIEF;
    const data = JSON.parse(raw) as { savedAt?: number; brief?: unknown };
    if (typeof data.savedAt !== "number" || Date.now() - data.savedAt > BRIEF_MAX_AGE_MS) {
      window.sessionStorage.removeItem(BRIEF_STORAGE_KEY);
      return EMPTY_BRIEF;
    }
    return readBrief(data.brief, spec);
  } catch {
    return EMPTY_BRIEF;
  }
}

function current(spec: BriefSpec): Brief {
  if (!memoryOnly || !brief) brief = read(spec);
  return brief;
}

export async function openBrief(): Promise<Brief> {
  return current(await loadBriefSpec());
}

export async function changeBrief(change: (current: Brief, spec: BriefSpec) => Brief): Promise<Brief> {
  const spec = await loadBriefSpec();
  // No waiting between reading and writing: two quick clicks must not overwrite each other.
  brief = change(current(spec), spec);
  try {
    if (isEmptyBrief(brief)) window.sessionStorage.removeItem(BRIEF_STORAGE_KEY);
    else window.sessionStorage.setItem(BRIEF_STORAGE_KEY, JSON.stringify({ savedAt: Date.now(), brief }));
    memoryOnly = false;
  } catch {
    memoryOnly = true;
  }
  listeners.forEach((listener) => listener());
  return brief;
}

export const clearBrief = () => changeBrief(() => EMPTY_BRIEF);
export const briefIsMemoryOnly = () => memoryOnly;

/** Test helper: a new page load. */
export function resetBriefStore() {
  brief = undefined;
  memoryOnly = false;
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** The brief and its contract, or null until both are read (never during server rendering). */
export function useBrief(enabled = true): { brief: Brief; spec: BriefSpec } | null {
  const [spec, setSpec] = useState<BriefSpec | null>(null);
  const latest = useSyncExternalStore(subscribe, () => brief, () => undefined);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void Promise.all([loadBriefSpec(), openBrief()]).then(
      ([loaded]) => active && setSpec(loaded),
      () => undefined, // without the contract the page works as if there were no brief
    );
    return () => {
      active = false;
    };
  }, [enabled]);
  return enabled && spec && latest ? { brief: latest, spec } : null;
}
