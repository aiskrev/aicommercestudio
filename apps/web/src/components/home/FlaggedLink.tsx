"use client";

import { ArrowLink } from "@/components/v5/blocks";
import type { SiteFlags } from "@/lib/site-flags";
import { useSiteFlags } from "@/lib/use-site-flags";

/** A link to an optional part of the site. Nothing is drawn while that part is switched off or the answer is missing. */
export function FlaggedLink({ flag, href, label }: { flag: keyof SiteFlags; href: string; label: string }) {
  if (!useSiteFlags()[flag]) return null;
  return <ArrowLink href={href} label={label} testId={`flagged-${flag}`} />;
}
