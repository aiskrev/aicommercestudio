"use client";

import { useEffect, useState } from "react";

import { briefTexts } from "@/i18n/brief";
import type { Locale } from "@/i18n/config";
import type { BriefSpec } from "@/lib/project-brief-spec";
import { loadBriefSpec } from "@/lib/project-brief-store";

export type ServiceAnswers = Record<string, string | string[]>;

/** Which optional questions fit the chosen service (three at most). Services without a set get none. */
export const QUESTIONS_FOR: Record<string, string[]> = {
  maintenance: ["platform", "catalogue", "connections"],
  store_development: ["platform", "catalogue", "connections"],
  payments_subscriptions: ["platform", "catalogue", "connections"],
  automation: ["frequency", "volume", "approval"],
  ai_agents: ["frequency", "volume", "approval"],
  integrations: ["frequency", "volume", "approval"],
  integration_care: ["frequency", "volume", "approval"],
  portals_web_apps: ["environment", "problem", "desired"],
  security_performance: ["environment", "problem", "desired"],
};

/** Optional, enumerated questions about the service. "I don't know" is always an answer. */
export function ServiceQuestions({ locale, service, answers, onChange }: { locale: Locale; service: string; answers: ServiceAnswers; onChange: (answers: ServiceAnswers) => void }) {
  const [spec, setSpec] = useState<BriefSpec | null>(null);
  const keys = QUESTIONS_FOR[service] ?? [];
  const wanted = keys.length > 0;
  useEffect(() => {
    if (!wanted) return;
    let active = true;
    void loadBriefSpec().then((loaded) => active && setSpec(loaded));
    return () => {
      active = false;
    };
  }, [wanted]);
  if (!spec || !wanted) return null;
  const t = briefTexts[locale].form;
  const rules = spec.tools.service_questions.facts;
  const set = (key: string, value: string | string[]) => {
    const next = { ...answers, [key]: value };
    if (value.length === 0) delete next[key];
    onChange(next);
  };
  return (
    <fieldset className="grid gap-5 rounded-[var(--radius-lg)] border border-line-subtle bg-surface-page/60 p-4 sm:p-5" data-testid="service-questions">
      <legend className="px-1 text-sm font-semibold text-fg">{t.questionsTitle}</legend>
      <p className="-mt-3 text-xs text-fg-muted">{t.questionsHint}</p>
      {keys.map((key) => {
        const rule = rules[key];
        const options = Object.entries(rule.options!);
        if (rule.type === "choice") {
          return (
            <div key={key}>
              <label htmlFor={`question-${key}`} className="field-label">
                {rule.label[locale]}
              </label>
              <select id={`question-${key}`} className="field" value={(answers[key] as string) ?? ""} onChange={(event) => set(key, event.target.value)}>
                <option value="">{t.choose}</option>
                {options.map(([value, text]) => (
                  <option key={value} value={value}>
                    {text[locale]}
                  </option>
                ))}
              </select>
            </div>
          );
        }
        const chosen = (answers[key] as string[]) ?? [];
        return (
          <fieldset key={key}>
            <legend className="field-label">{rule.label[locale]}</legend>
            <div className="grid gap-x-4 sm:grid-cols-2">
              {options.map(([value, text]) => (
                <label key={value} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm text-fg-secondary">
                  <input
                    type="checkbox"
                    className="checkbox"
                    checked={chosen.includes(value)}
                    onChange={() => {
                      const alone = value === "none" || value === "unknown";
                      if (chosen.includes(value)) set(key, chosen.filter((v) => v !== value));
                      else set(key, alone ? [value] : [...chosen.filter((v) => v !== "none" && v !== "unknown"), value]);
                    }}
                  />
                  {text[locale]}
                </label>
              ))}
            </div>
          </fieldset>
        );
      })}
    </fieldset>
  );
}
