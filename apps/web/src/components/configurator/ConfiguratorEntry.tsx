"use client";

import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { buttonClass, cx } from "@/components/ui/primitives";
import { onceValue } from "@/lib/once-value";
import { useServerSwitches } from "@/lib/server-switches";

/** Reads the runtime flag once per page load (the pages that show the link are prerendered). */
const store = onceValue(false, async () => {
  const response = await fetch("/api/configurator-flag", { cache: "no-store" });
  if (!response.ok) throw new Error(String(response.status));
  const data: { enabled?: unknown } = await response.json();
  return data.enabled === true;
});

export const loadConfiguratorEnabled = store.load;
export const useConfiguratorEnabled = () => store.useValue(useServerSwitches().configurator);
/** Test helper: forget the answer between tests. */
export const resetConfiguratorEnabledCache = () => store.reset();

/**
 * "Configure a project" entry point. Rendered only when the configurator is switched on, so with the flag off
 * nothing changes on any page.
 */
export function ConfiguratorEntry({ href, label, variant = "primary", className }: { href: string; label: string; variant?: "primary" | "secondary"; className?: string }) {
  if (!useConfiguratorEnabled()) return null;
  return (
    <Link href={href} className={cx(buttonClass(variant), className)} data-testid="configurator-entry">
      <span className="btn-label">{label}</span>
      <Icon name="arrowRight" className="btn-icon h-4 w-4" />
    </Link>
  );
}
