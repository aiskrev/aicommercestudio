"use client";

import type { SiteFlags } from "@/lib/site-flags";
import { useSiteFlags } from "@/lib/use-site-flags";

/** A list item that links to an optional section of the same page, only while that section is switched on. */
export function OptionalJumpLink({ flag, anchor, children }: { flag: keyof SiteFlags; anchor: string; children: string }) {
  if (!useSiteFlags()[flag]) return null;
  return (
    <li>
      <a href={`#${anchor}`} className="badge inline-flex min-h-11 items-center hover:text-fg">
        {children}
      </a>
    </li>
  );
}
