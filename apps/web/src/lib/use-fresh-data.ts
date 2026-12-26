import { useEffect } from "react";

import { AccountError } from "@/lib/account-api";

/** The session ended, or what the page shows is not this person's any more. */
export const accessLost = (reason: unknown) => reason instanceof AccountError && [401, 403, 404].includes(reason.status);


/**
 * Keeps private data from outliving the session that loaded it. A page brought back from the browser's memory is
 * emptied before it asks the server again, and a tab the person returns to asks again too: after a sign-out, an
 * expired session or a removed membership the answer is a refusal and the caller clears what it holds.
 */
export function useFreshData(reload: () => void, clear: () => void) {
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      clear();
      reload();
    };
    const visible = () => {
      if (document.visibilityState === "visible") reload();
    };
    window.addEventListener("pageshow", restored);
    document.addEventListener("visibilitychange", visible);
    return () => {
      window.removeEventListener("pageshow", restored);
      document.removeEventListener("visibilitychange", visible);
    };
  }, [reload, clear]);
}
