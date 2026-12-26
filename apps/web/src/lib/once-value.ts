"use client";

import { useEffect, useSyncExternalStore } from "react";

/**
 * One answer for the whole page load, asked at most once. The first render in the browser uses `fallback`, as the server
 * did, even in a part of the page that becomes interactive after the answer has arrived, so the two never differ.
 * A failed request gives `fallback` and is repeated on the next mount.
 */
export function onceValue<T>(fallback: T, ask: () => Promise<T>) {
  let value: T | undefined;
  let pending: Promise<T> | undefined;
  const listeners = new Set<() => void>();
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  const current = () => (value === undefined ? fallback : value);

  function load(): Promise<T> {
    if (value !== undefined) return Promise.resolve(value);
    if (typeof fetch !== "function") return Promise.resolve(fallback);
    if (!pending) {
      const request = ask().then(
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

  function useValue(): T {
    useEffect(() => {
      void load();
    }, []);
    return useSyncExternalStore(subscribe, current, () => fallback);
  }

  /** Test helper: forget the answer, or set it. */
  function reset(next?: T) {
    value = next;
    pending = undefined;
  }

  return { load, useValue, reset };
}
