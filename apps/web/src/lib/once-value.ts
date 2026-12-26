"use client";

import { useEffect, useSyncExternalStore } from "react";

/** A slow answer counts as no answer for this page view: the page keeps what the server rendered. */
export const ANSWER_TIMEOUT_MS = 5_000;

async function inTime<T>(answer: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("timeout")), ANSWER_TIMEOUT_MS);
  });
  try {
    return await Promise.race([answer, late]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * One answer for the whole page load, asked at most once. The first render in the browser uses `rendered`, what the server
 * put in the HTML (`fallback` unless given), even in a part of the page that becomes interactive after the answer has
 * arrived, so the two never differ.
 * A failed or slow request changes nothing and is repeated on the next mount.
 */
export function onceValue<T>(fallback: T, ask: () => Promise<T>) {
  let value: T | undefined;
  let pending: Promise<T> | undefined;
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };

  function load(): Promise<T> {
    if (value !== undefined) return Promise.resolve(value);
    if (typeof fetch !== "function") return Promise.resolve(fallback);
    if (!pending) {
      const request = inTime(ask()).then(
        (answer) => {
          if (pending !== request) return answer; // forgotten meanwhile
          value = answer;
          for (const listener of listeners) listener();
          return answer;
        },
        () => {
          if (pending === request) pending = undefined;
          return fallback;
        },
      );
      pending = request;
    }
    return pending;
  }

  function useValue(rendered: T = fallback): T {
    useEffect(() => {
      void load();
    }, []);
    return useSyncExternalStore(subscribe, () => (value === undefined ? rendered : value), () => rendered);
  }

  /** Test helper: forget the answer, or set it. */
  function reset(next?: T) {
    value = next;
    pending = undefined;
  }

  return { load, useValue, reset };
}
