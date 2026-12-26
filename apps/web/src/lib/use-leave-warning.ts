"use client";

import { useEffect } from "react";

/**
 * While `active`, the browser asks with its own dialog before the page is left: another language, a reload, a closed tab.
 * What was typed is not kept anywhere, so the visitor has to know that it goes with the page.
 */
export function useLeaveWarning(active: boolean) {
  useEffect(() => {
    if (!active) return;
    const ask = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = true; // browsers before 2023
    };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [active]);
}
