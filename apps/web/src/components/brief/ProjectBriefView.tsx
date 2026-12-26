"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Alert, Button, buttonClass } from "@/components/ui/primitives";
import { briefTexts } from "@/i18n/brief";
import { type Locale, localizePath } from "@/i18n/config";
import { type Brief, factText, includedFacts, isEmptyBrief, isOutdated, toBriefPayload, withAmounts, withFact, withoutItem } from "@/lib/project-brief";
import type { BriefSpec } from "@/lib/project-brief-spec";
import { briefIsMemoryOnly, changeBrief, clearBrief, useBrief } from "@/lib/project-brief-store";
import { routes } from "@/lib/routes";

/** Plain text of what is included, for the clipboard. */
export function briefSummaryText(brief: Brief, spec: BriefSpec, locale: Locale): string {
  const t = briefTexts[locale];
  const names = (keys: string[], from: Record<string, { bg: string; en: string }>) => keys.map((key) => from[key]?.[locale] ?? key).join(", ");
  return [
    t.title,
    brief.goal && `${t.goal}: ${names([brief.goal], spec.goals)}`,
    brief.nextStep && `${t.nextStep}: ${names([brief.nextStep], spec.nextSteps)}`,
    brief.constraints.length > 0 && `${t.constraints}: ${names(brief.constraints, spec.constraints)}`,
    brief.questions.length > 0 && `${t.questions}: ${names(brief.questions, spec.questions)}`,
    ...brief.items.flatMap((item) => {
      const rules = spec.tools[item.tool];
      const lines = includedFacts(item).map(([key, fact]) => `- ${rules?.facts[key]?.label[locale] ?? key}: ${factText(rules?.facts[key], fact.value, locale)} (${t.origins[fact.origin]})`);
      return lines.length > 0 ? ["", `${rules?.title[locale] ?? item.tool} (${item.version})`, ...lines] : [];
    }),
    "",
    t.notOffer,
  ]
    .filter((line) => typeof line === "string")
    .join("\n");
}

/** Review, change, print and clear the brief. Leaving the page changes nothing and sends nothing. */
export function ProjectBriefView({ locale, toolHrefs }: { locale: Locale; toolHrefs: Record<string, string> }) {
  const state = useBrief();
  const [message, setMessage] = useState("");
  // The pressed button disappears with the summary or its line: the focus goes to what is left, not to the top of the page.
  const removed = useRef(false);
  const latest = state?.brief;
  useEffect(() => {
    if (!removed.current) return;
    removed.current = false;
    document.getElementById(latest && isEmptyBrief(latest) ? "brief-empty-text" : "brief-results-title")?.focus();
  }, [latest]);
  const t = briefTexts[locale];
  if (!state) return <div className="min-h-64" aria-busy="true" />;
  const { brief, spec } = state;

  if (isEmptyBrief(brief)) {
    return (
      <div className="panel grid justify-items-start gap-5 p-6 sm:p-8" data-testid="brief-empty">
        <p id="brief-empty-text" tabIndex={-1} className="text-fg-secondary focus:outline-none">
          {t.empty}
        </p>
        <Link href={localizePath(locale, routes.tools)} className={buttonClass("primary")}>
          {t.openTools}
        </Link>
        <p role="status" className="text-sm text-fg-muted empty:hidden">
          {message}
        </p>
      </div>
    );
  }

  const hasAmounts = brief.items.some((item) => includedFacts(item).some(([key]) => spec.tools[item.tool]?.facts[key]?.money));
  const canHaveAmounts = brief.items.some((item) => Object.keys(item.facts).some((key) => spec.tools[item.tool]?.facts[key]?.money));
  const toggle = (list: "constraints" | "questions", key: string) =>
    void changeBrief((current) => ({ ...current, [list]: current[list].includes(key) ? current[list].filter((k) => k !== key) : [...current[list], key] }));

  // The value is read before the store answers: React puts a controlled field back in the meantime.
  const choose = (field: "goal" | "nextStep", value: string) => void changeBrief((current) => ({ ...current, [field]: value || undefined }));

  async function copy() {
    try {
      await navigator.clipboard.writeText(briefSummaryText(brief, spec, locale));
      setMessage(t.copied);
    } catch {
      setMessage(t.copyFailed);
    }
  }

  return (
    <div className="grid gap-8" data-testid="project-brief">
      <Alert tone="info" role="note">
        {t.notOffer}
      </Alert>
      {briefIsMemoryOnly() && <Alert tone="warning">{t.memoryOnly}</Alert>}

      <div className="panel grid gap-6 p-5 sm:p-7">
        <div className="grid gap-6 sm:grid-cols-2">
          {(
            [
              ["goal", t.goal, spec.goals, brief.goal],
              ["nextStep", t.nextStep, spec.nextSteps, brief.nextStep],
            ] as const
          ).map(([field, label, options, value]) => (
            <div key={field}>
              <label htmlFor={`brief-${field}`} className="field-label">
                {label}
              </label>
              <select id={`brief-${field}`} className="field" value={value ?? ""} onChange={(event) => choose(field, event.target.value)}>
                <option value="">{t.goalNone}</option>
                {Object.entries(options).map(([key, text]) => (
                  <option key={key} value={key}>
                    {text[locale]}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
        {(
          [
            ["constraints", t.constraints, spec.constraints],
            ["questions", t.questions, spec.questions],
          ] as const
        ).map(([list, legend, options]) => (
          <fieldset key={list} className={brief[list].length > 0 ? undefined : "print:hidden"}>
            <legend className="field-label">{legend}</legend>
            <div className="mt-1 grid gap-2 sm:grid-cols-2">
              {Object.entries(options).map(([key, text]) => (
                <label key={key} className={`flex min-h-11 cursor-pointer items-center gap-3 text-sm text-fg-secondary ${brief[list].includes(key) ? "" : "print:hidden"}`}>
                  <input type="checkbox" className="checkbox" checked={brief[list].includes(key)} onChange={() => toggle(list, key)} />
                  {text[locale]}
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </div>

      <section aria-labelledby="brief-results-title" className="grid gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="brief-results-title" tabIndex={-1} className="t-h3-lg focus:outline-none">
            {t.results}
          </h2>
          {canHaveAmounts && (
            <Button type="button" variant="secondary" size="sm" className="print:hidden" onClick={() => void changeBrief((current) => withAmounts(current, spec, !hasAmounts))}>
              {hasAmounts ? t.amountsOut : t.amountsIn}
            </Button>
          )}
          {brief.items.length > 0 && <p className="w-full text-sm text-fg-muted">{t.asAdded}</p>}
        </div>
        {brief.items.map((item) => {
          const rules = spec.tools[item.tool];
          const title = rules.title[locale];
          return (
            <article key={item.tool} className="panel grid gap-4 p-5 sm:p-6" data-testid={`brief-item-${item.tool}`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="t-h3">{title}</h3>
                <div className="flex flex-wrap gap-4 text-sm print:hidden">
                  {toolHrefs[item.tool] && (
                    <Link href={toolHrefs[item.tool]} className="link inline-flex min-h-6 items-center">
                      {t.openTool}
                    </Link>
                  )}
                  <button type="button" className="link min-h-6" aria-label={t.removeItemLabel.replace("{title}", title)} onClick={() => {
                      removed.current = true;
                      void changeBrief((current) => withoutItem(current, item.tool));
                    }}
                  >
                    {t.removeItem}
                  </button>
                </div>
              </div>
              {isOutdated(spec, item) && <Alert tone="warning">{t.outdated}</Alert>}
              <ul className="grid gap-1">
                {Object.entries(item.facts).map(([key, fact]) => {
                  const rule = rules.facts[key];
                  return (
                    <li key={key} className={fact.off ? "print:hidden" : undefined}>
                      <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-[var(--radius-md)] px-1 py-2 text-sm">
                        <input
                          type="checkbox"
                          className="checkbox mt-0.5 shrink-0 print:hidden"
                          checked={!fact.off}
                          aria-label={t.include.replace("{label}", rule.label[locale])}
                          onChange={() => void changeBrief((current) => withFact(current, item.tool, key, Boolean(fact.off)))}
                        />
                        <span className={`grid flex-1 gap-x-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] ${fact.off ? "text-fg-subtle line-through" : "text-fg-secondary"}`}>
                          <span>{rule.label[locale]}</span>
                          <span className="min-w-0 break-words">
                            <strong className="font-semibold text-fg">{factText(rule, fact.value, locale)}</strong> <span className="text-xs text-fg-muted">({t.origins[fact.origin]})</span>
                          </span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </article>
          );
        })}
      </section>

      <div className="grid gap-3 print:hidden">
        <div className="flex flex-wrap gap-3">
          {toBriefPayload(brief, spec, locale) && (
            <Link href={localizePath(locale, `${routes.contact}?rezyume=1`)} className={buttonClass("primary")}>
              {t.attach}
            </Link>
          )}
          <Button type="button" variant="secondary" onClick={() => window.print()}>
            {t.print}
          </Button>
          <Button type="button" variant="secondary" onClick={copy}>
            {t.copy}
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              removed.current = true;
              void clearBrief();
              setMessage(t.cleared);
            }}
          >
            {t.clear}
          </Button>
        </div>
        <p role="status" aria-live="polite" className="min-h-5 text-sm text-fg-muted">
          {message}
        </p>
        <p className="text-sm text-fg-muted">{t.attachHint}</p>
        <p className="text-sm text-fg-muted">{t.storage}</p>
      </div>
    </div>
  );
}
