"use client";

import { useSyncExternalStore } from "react";

import { type CostSelection, EMPTY_SELECTION } from "@/lib/total-cost";

/**
 * What the visitor selected in the total cost calculator. It lives in the memory of the open page only: no browser
 * storage and nothing in the address. The care guide uses it to bring its recommended plan along.
 */
let selection: CostSelection = EMPTY_SELECTION;
const listeners = new Set<() => void>();

export const readCostSelection = () => selection;

export function setCostSelection(next: CostSelection) {
  selection = next;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export const useCostSelection = () => useSyncExternalStore(subscribe, readCostSelection, () => EMPTY_SELECTION);
