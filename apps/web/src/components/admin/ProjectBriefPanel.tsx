"use client";

import { useEffect, useState } from "react";

import { useAdminI18n } from "@/components/admin/AdminI18n";
import { Panel, Pill } from "@/components/admin/ui";
import { enquiryTexts } from "@/i18n/admin/enquiry";
import type { LeadProjectBrief } from "@/lib/admin-types";
import { factText } from "@/lib/project-brief";
import type { BriefSpec, Origin } from "@/lib/project-brief-spec";
import { loadBriefSpec } from "@/lib/project-brief-store";

const CHECK_TONE: Record<LeadProjectBrief["items"][number]["check"], string> = {
  confirmed: "bg-emerald-400/10 text-emerald-300 ring-emerald-400/30",
  not_checked: "bg-white/[0.04] text-slate-300 ring-white/10",
  differs: "bg-amber-400/10 text-amber-300 ring-amber-400/30",
  other_version: "bg-amber-400/10 text-amber-300 ring-amber-400/30",
};

/**
 * What the visitor attached to the enquiry, with the origin of every value and the server's own check. Names come from
 * the current lists; a key that no longer exists is shown as stored, so old enquiries stay readable.
 */
export function ProjectBriefPanel({ brief, service, source }: { brief: LeadProjectBrief; service?: string; source?: string }) {
  const { t: dict, locale } = useAdminI18n();
  const t = dict.projectBrief;
  const extra = enquiryTexts[locale];
  const [spec, setSpec] = useState<BriefSpec | null | "failed">(null);
  useEffect(() => {
    let active = true;
    loadBriefSpec().then(
      (loaded) => active && setSpec(loaded),
      () => active && setSpec("failed"),
    );
    return () => {
      active = false;
    };
  }, []);
  if (!spec) return null;
  const known = spec === "failed" ? null : spec;

  const names = (keys: string[], from: Record<string, { bg: string; en: string }> | undefined) => (keys.length ? keys.map((key) => from?.[key]?.[locale] ?? key).join(", ") : t.notStated);
  const GROUPS: { key: "entered" | "system"; origins: Origin[] }[] = [
    { key: "entered", origins: ["entered"] },
    { key: "system", origins: ["calculated", "estimate", "catalogue", "demo"] },
  ];

  return (
    <Panel title={t.title}>
      <div className="grid gap-6 text-sm" data-testid="lead-project-brief">
        <p className="text-xs text-slate-400">{t.note}</p>
        {!known && <p className="text-xs text-amber-200">{extra.namesMissing}</p>}
        <dl className="grid gap-4 sm:grid-cols-2">
          {(
            [
              ...(service ? [[extra.service, service] as const] : []),
              ...(source ? [[extra.source, source] as const] : []),
              [t.goal, names(brief.goal ? [brief.goal] : [], known?.goals)],
              [t.nextStep, names(brief.next_step ? [brief.next_step] : [], known?.nextSteps)],
              [t.constraints, names(brief.constraints, known?.constraints)],
              [t.questions, names(brief.open_questions, known?.questions)],
            ]
          ).map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-slate-400">{label}</dt>
              <dd className="mt-1 text-slate-200">{value}</dd>
            </div>
          ))}
        </dl>
        {brief.items.map((item) => {
          const rules = known?.tools[item.tool];
          return (
            <section key={item.tool} className="rounded-xl border border-white/[0.06] p-4" data-testid={`lead-brief-${item.tool}`}>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-semibold text-white">{rules?.title[locale] ?? item.tool}</h3>
                <Pill tone={CHECK_TONE[item.check]}>{t.checks[item.check]}</Pill>
                <span className="text-xs text-slate-400">{t.version.replace("{version}", item.version)}</span>
              </div>
              {GROUPS.map(({ key, origins }) => {
                const facts = item.facts.filter((fact) => origins.includes(fact.origin));
                return facts.length === 0 ? null : (
                  <div key={key} className="mt-4">
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">{t.groups[key]}</p>
                    <dl className="mt-2 grid gap-x-6 gap-y-2 sm:grid-cols-2">
                      {facts.map((fact) => (
                        <div key={fact.key} className="flex flex-wrap justify-between gap-x-3 border-b border-white/[0.05] pb-1">
                          <dt className="text-slate-400">{rules?.facts[fact.key]?.label[locale] ?? fact.key}</dt>
                          <dd className="text-slate-100">
                            {factText(rules?.facts[fact.key], fact.value, locale)}
                            {(fact.origin === "estimate" || fact.origin === "demo" || fact.origin === "catalogue") && <span className="text-xs text-slate-400"> ({t.origins[fact.origin]})</span>}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                );
              })}
            </section>
          );
        })}
        <p className="text-xs text-slate-400">
          {extra.staffNotes} {extra.formatVersion}: {brief.schema_version}.
        </p>
      </div>
    </Panel>
  );
}
