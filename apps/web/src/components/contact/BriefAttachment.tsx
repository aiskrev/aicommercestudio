"use client";

import Link from "next/link";

import { Alert } from "@/components/ui/primitives";
import { briefTexts } from "@/i18n/brief";
import { type Locale, localizePath } from "@/i18n/config";
import { type Brief, factText, includedFacts, withFact } from "@/lib/project-brief";
import type { BriefSpec } from "@/lib/project-brief-spec";
import { changeBrief } from "@/lib/project-brief-store";
import { routes } from "@/lib/routes";

/** What exactly goes with the enquiry. Not attached unless the visitor came to attach it or ticks the box. */
export function BriefAttachment({ locale, brief, spec, attached, onChange }: { locale: Locale; brief: Brief; spec: BriefSpec; attached: boolean; onChange: (attached: boolean) => void }) {
  const t = briefTexts[locale];
  const f = t.form;
  const items = brief.items.map((item) => ({ item, facts: includedFacts(item) })).filter(({ facts }) => facts.length > 0);
  const choices = [
    brief.goal && [t.goal, spec.goals[brief.goal]?.[locale]],
    brief.nextStep && [t.nextStep, spec.nextSteps[brief.nextStep]?.[locale]],
    brief.constraints.length > 0 && [t.constraints, brief.constraints.map((key) => spec.constraints[key]?.[locale]).join(", ")],
    brief.questions.length > 0 && [t.questions, brief.questions.map((key) => spec.questions[key]?.[locale]).join(", ")],
  ].filter((row): row is [string, string] => Array.isArray(row));

  return (
    <div className="grid gap-3 rounded-[var(--radius-lg)] border border-line-subtle bg-surface-page/60 p-4 sm:p-5" data-testid="contact-brief" data-attached={attached}>
      <label className="flex cursor-pointer gap-3 text-sm text-fg-secondary">
        <input type="checkbox" className="checkbox mt-0.5" checked={attached} onChange={(event) => onChange(event.target.checked)} />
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
              <summary className="link min-h-6 cursor-pointer">{f.show}</summary>
              <div className="mt-3 grid gap-4">
                {choices.length > 0 && (
                  <ul className="grid gap-1 text-fg-secondary">
                    {choices.map(([label, value]) => (
                      <li key={label}>
                        {label}: <strong className="font-semibold text-fg">{value}</strong>
                      </li>
                    ))}
                  </ul>
                )}
                {items.map(({ item, facts }) => (
                  <div key={item.tool}>
                    <p className="font-semibold text-fg">{spec.tools[item.tool].title[locale]}</p>
                    <ul className="mt-1 grid gap-1">
                      {facts.map(([key, fact]) => {
                        const rule = spec.tools[item.tool].facts[key];
                        return (
                          <li key={key} className="flex items-start justify-between gap-3 text-fg-secondary">
                            <span className="min-w-0 break-words">
                              {rule.label[locale]}: <strong className="font-semibold text-fg">{factText(rule, fact.value, locale)}</strong>
                            </span>
                            <button
                              type="button"
                              className="link min-h-6 shrink-0 text-xs"
                              aria-label={f.removeLine.replace("{label}", rule.label[locale])}
                              onClick={() => void changeBrief((current) => withFact(current, item.tool, key, false))}
                            >
                              {t.removeItem}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            </details>
          )}
          <Link href={localizePath(locale, routes.projectBrief)} className="link inline-flex min-h-6 items-center text-sm">
            {f.edit}
          </Link>
        </>
      )}
    </div>
  );
}
