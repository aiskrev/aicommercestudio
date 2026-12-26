"use client";

import Link from "next/link";
import { useRef } from "react";

import { Alert } from "@/components/ui/primitives";
import { briefTexts } from "@/i18n/brief";
import { type Locale, localizePath } from "@/i18n/config";
import { type Brief, factText, includedFacts, withFact } from "@/lib/project-brief";
import type { BriefSpec } from "@/lib/project-brief-spec";
import { briefIsMemoryOnly, changeBrief } from "@/lib/project-brief-store";
import { routes } from "@/lib/routes";

/** What exactly goes with the enquiry. Not attached unless the visitor came to attach it or ticks the box. */
export function BriefAttachment({
  locale,
  brief,
  spec,
  attached,
  typed,
  onChange,
}: {
  locale: Locale;
  brief: Brief;
  spec: BriefSpec;
  attached: boolean;
  /** Something is typed in the form around it, which is lost when the page is left. */
  typed: boolean;
  onChange: (attached: boolean) => void;
}) {
  const t = briefTexts[locale];
  const f = t.form;
  const checkbox = useRef<HTMLInputElement>(null);
  const summary = useRef<HTMLElement>(null);
  const items = brief.items.map((item) => ({ item, facts: includedFacts(item) })).filter(({ facts }) => facts.length > 0);
  const without = (list: "constraints" | "questions", key: string) => (current: Brief) => ({ ...current, [list]: current[list].filter((other) => other !== key) });
  const choices: { id: string; label: string; value: string; remove: string; change: (current: Brief) => Brief }[] = [
    ...(brief.goal ? [{ id: "goal", label: t.goal, value: spec.goals[brief.goal][locale], remove: t.goal, change: (current: Brief) => ({ ...current, goal: undefined }) }] : []),
    ...(brief.nextStep ? [{ id: "next-step", label: t.nextStep, value: spec.nextSteps[brief.nextStep][locale], remove: t.nextStep, change: (current: Brief) => ({ ...current, nextStep: undefined }) }] : []),
    ...(["constraints", "questions"] as const).flatMap((list) =>
      brief[list].map((key) => {
        const value = spec[list][key][locale];
        return { id: `${list}-${key}`, label: t[list], value, remove: value, change: without(list, key) };
      }),
    ),
  ];

  /** The pressed button goes away with its line: the keyboard goes on from what is left. */
  async function remove(change: (current: Brief) => Brief) {
    await changeBrief(change);
    requestAnimationFrame(() => (summary.current ?? checkbox.current ?? document.getElementById("contact-message"))?.focus());
  }

  const line = (key: string, label: string, value: string, removes: string, change: (current: Brief) => Brief) => (
    <li key={key} className="flex items-start justify-between gap-3 text-fg-secondary">
      <span className="min-w-0 break-words">
        {label}: <strong className="font-semibold text-fg">{value}</strong>
      </span>
      <button type="button" className="link min-h-6 shrink-0 text-xs" aria-label={f.removeLine.replace("{label}", removes)} onClick={() => void remove(change)}>
        {t.removeItem}
      </button>
    </li>
  );
  const editLink = { href: localizePath(locale, routes.projectBrief), className: "link inline-flex min-h-6 items-center text-sm", children: f.edit };

  return (
    <div className="grid gap-3 rounded-[var(--radius-lg)] border border-line-subtle bg-surface-page/60 p-4 sm:p-5" data-testid="contact-brief" data-attached={attached}>
      <label className="flex cursor-pointer gap-3 text-sm text-fg-secondary">
        <input ref={checkbox} type="checkbox" className="checkbox mt-0.5" checked={attached} onChange={(event) => onChange(event.target.checked)} />
        <span>
          <span className="block font-semibold text-fg">{attached ? f.title : f.offer.replace("{count}", String(items.length))}</span>
          {!attached && <span className="mt-1 block text-xs text-fg-muted">{f.offerHint}</span>}
        </span>
      </label>
      {attached && (
        <>
          {items.length === 0 && choices.length === 0 ? (
            <Alert tone="info">{f.nothing}</Alert>
          ) : (
            <details className="text-sm">
              <summary ref={summary} className="link min-h-6 cursor-pointer">
                {f.show}
              </summary>
              <div className="mt-3 grid gap-4">
                {choices.length > 0 && <ul className="grid gap-1">{choices.map((choice) => line(choice.id, choice.label, choice.value, choice.remove, choice.change))}</ul>}
                {items.map(({ item, facts }) => (
                  <div key={item.tool}>
                    <p className="font-semibold text-fg">{spec.tools[item.tool].title[locale]}</p>
                    <ul className="mt-1 grid gap-1">
                      {facts.map(([key, fact]) => {
                        const rule = spec.tools[item.tool].facts[key];
                        return line(key, rule.label[locale], factText(rule, fact.value, locale), rule.label[locale], (current) => withFact(current, item.tool, key, false));
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            </details>
          )}
          {/* An ordinary page load, so that the browser asks before typed text is lost. A summary kept in memory only needs the other kind. */}
          {typed && !briefIsMemoryOnly() ? <a {...editLink} /> : <Link {...editLink} />}
        </>
      )}
    </div>
  );
}
