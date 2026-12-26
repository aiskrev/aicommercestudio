import { randomUUID } from "node:crypto";

import { projectConfiguratorEnabled } from "@/lib/configurator-flag";
import { siteFlags } from "@/lib/site-flags";

/**
 * The image is built with every optional part off, and the switches change only when the server starts. So the prerendered
 * pages that show an optional part are made again once, right after the start, and not on a timer: a timer would often run
 * during a visit and hold back its document. If the call fails, `revalidate = 3600` on those pages still picks them up.
 */
export const SWITCHED_PAGES = [
  "/[locale]",
  "/[locale]/paketi",
  "/[locale]/tseni",
  "/[locale]/proektni-paketi",
  "/[locale]/demo-tsentar",
  "/[locale]/ai-agenti/[agent]",
] as const;

export const REFRESH_HEADER = "x-switch-refresh";

// The start-up code and the route are separate bundles of one process: only that process knows the token.
const store = globalThis as typeof globalThis & { __switchRefresh?: string };

export const refreshToken = () => store.__switchRefresh;

export const anySwitchOn = () => projectConfiguratorEnabled() || Object.values(siteFlags()).some(Boolean);

/** Asks this server to forget the pages from the build. Repeated until the server listens. Never throws. */
export async function refreshSwitchedPages(attempts = 60, pauseMs = 500): Promise<boolean> {
  if (!anySwitchOn()) return false; // what was built is already right
  const token = (store.__switchRefresh = randomUUID());
  for (let i = 0; i < attempts; i++) {
    try {
      const answer = await fetch(`http://127.0.0.1:${process.env.PORT ?? 3000}/api/site-flags`, { method: "POST", headers: { [REFRESH_HEADER]: token } });
      if (answer.ok) return true;
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, pauseMs));
  }
  console.error("switch refresh: the pages keep the state of the build for up to an hour");
  return false;
}
