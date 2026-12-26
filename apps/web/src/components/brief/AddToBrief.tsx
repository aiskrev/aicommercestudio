"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Icon } from "@/components/ui/Icon";
import { Button } from "@/components/ui/primitives";
import { briefTexts } from "@/i18n/brief";
import { type Locale, localizePath } from "@/i18n/config";
import { trackFunnelChoice } from "@/lib/analytics";
import { type FactInput, differs, toItem, withItem } from "@/lib/project-brief";
import { changeBrief, useBrief } from "@/lib/project-brief-store";
import { routes } from "@/lib/routes";
import { useSiteFlags } from "@/lib/use-site-flags";

/**
 * "Add to enquiry" next to a tool result (docs/PROJECT_BRIEF.md). It keeps the listed facts in this browser tab and
 * never sends anything. `facts` holds numbers and list keys only; free text and names must not be passed.
 * `merge` adds to the values already chosen (the agent library adds one agent at a time).
 * Draws nothing while the brief is switched off.
 */
export function AddToBrief({ locale, tool, facts, label, merge = false, className }: { locale: Locale; tool: string; facts: FactInput; label?: string; merge?: boolean; className?: string }) {
  const enabled = useSiteFlags().projectBrief;
  const state = useBrief(enabled);
  const [message, setMessage] = useState("");
  const added = useRef(false);
  const review = useRef<HTMLAnchorElement>(null);
  const t = briefTexts[locale];

  const stored = state?.brief.items.find((item) => item.tool === tool);
  const wanted = merge && stored ? merged(facts, stored.facts) : facts;
  const current = state ? toItem(state.spec, tool, wanted) : null;
  const same = stored && current && !differs(stored, current);
  // The button goes away once the result is in the summary: the focus moves to the link beside it, not to the top of the page.
  useEffect(() => {
    if (!added.current || !same) return;
    added.current = false;
    review.current?.focus();
  }, [same]);
  if (!enabled) return null;
  const status = same ? t.added : stored && !merge ? t.changed : message;

  async function add() {
    setMessage("");
    added.current = true;
    try {
      const next = await changeBrief((brief, spec) => {
        const existing = brief.items.find((item) => item.tool === tool);
        const item = toItem(spec, tool, merge && existing ? merged(facts, existing.facts) : facts);
        if (!item) throw new Error("nothing to add");
        return withItem(brief, item);
      });
      if (!next.items.some((item) => item.tool === tool)) return setMessage(t.failed);
      trackFunnelChoice("brief_updated", locale, tool);
    } catch {
      setMessage(t.failed);
    }
  }

  return (
    <div className={className} data-testid="add-to-brief">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 print:hidden">
        {!same && (
          <Button type="button" variant="secondary" size="sm" onClick={add}>
            {stored && !merge ? t.update : (label ?? t.add)}
          </Button>
        )}
        {stored && (
          <Link ref={review} href={localizePath(locale, routes.projectBrief)} className="link inline-flex min-h-6 items-center gap-2 text-sm">
            {t.review}
            <Icon name="arrowRight" className="h-4 w-4" />
          </Link>
        )}
      </div>
      <p role="status" aria-live="polite" className="mt-2 text-sm text-fg-muted empty:hidden print:hidden">
        {status}
      </p>
    </div>
  );
}

function merged(facts: FactInput, stored: Record<string, { value: unknown }>): FactInput {
  return Object.fromEntries(
    Object.entries(facts).map(([key, value]) => {
      const before = stored[key]?.value;
      return [key, Array.isArray(value) && Array.isArray(before) ? [...new Set([...before, ...value])] : value];
    }),
  ) as FactInput;
}
