"use client";

import Link from "next/link";

import type { SiteFlags } from "@/lib/site-flags";
import { useSiteFlags } from "@/lib/use-site-flags";

/**
 * A list item that links to an optional section, only while that section is switched on. The section is on the same page
 * unless `page` names another one.
 */
export function OptionalJumpLink({ flag, anchor, page, children }: { flag: keyof SiteFlags; anchor: string; page?: string; children: string }) {
  if (!useSiteFlags()[flag]) return null;
  const className = "badge inline-flex min-h-11 items-center hover:text-fg";
  return (
    <li>
      {page ? (
        <Link href={`${page}#${anchor}`} className={className}>
          {children}
        </Link>
      ) : (
        <a href={`#${anchor}`} className={className}>
          {children}
        </a>
      )}
    </li>
  );
}
