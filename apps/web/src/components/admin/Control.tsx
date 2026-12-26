"use client";

import { useState } from "react";

import { useAdminI18n } from "@/components/admin/AdminI18n";
import { useAdminRole } from "@/components/admin/AdminRole";
import { AdminPageHeader } from "@/components/admin/AdminShell";
import { EmptyState, ErrorState, LoadingState, Panel, StatsSkeleton } from "@/components/admin/ui";
import { buttonClass, cx } from "@/components/ui/primitives";
import type { Locale } from "@/i18n/config";
import { fmt } from "@/i18n/admin";
import type { ControlDictionary } from "@/i18n/admin/control";
import type { ControlBusiness, ControlMetric, ControlTechnical } from "@/lib/admin-types";
import { formatDate, formatDateTime } from "@/lib/format";
import { useAdminData } from "@/lib/use-admin-data";

const PRESETS = ["7", "30", "90"] as const;
const DAY = 86_400_000;
const MONEY = new Set(["potential_one_time", "potential_monthly", "accepted_value", "invoiced", "received"]);
export const CHECK_COMMAND = "python -m app.cli site-check --base http://web:3000";

/** Today's calendar day in Sofia, as YYYY-MM-DD: the days of the figures are days there. */
function today(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Sofia" }).format(new Date());
}

function daysBefore(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) - days * DAY).toISOString().slice(0, 10);
}

function save(name: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/** The owner's control panel (docs/CONTROL_PANEL.md): figures for administrators, the state of the site for all staff. */
export function Control() {
  const { t: dict } = useAdminI18n();
  const isAdmin = useAdminRole() === "admin";
  return (
    <>
      <AdminPageHeader title={dict.control.title} description={isAdmin ? dict.control.description : dict.control.descriptionStaff} />
      <div className="grid gap-6">
        {isAdmin && <Business />}
        <Technical />
      </div>
    </>
  );
}

function Business() {
  const { t: dict, locale } = useAdminI18n();
  const t = dict.control;
  const [period, setPeriod] = useState(() => ({ from: daysBefore(today(), 29), to: today() }));
  const [draft, setDraft] = useState(period);
  const [invalid, setInvalid] = useState(false);
  const query = `from=${period.from}&to=${period.to}`;
  const { data, error, errorId, loading, reload } = useAdminData<ControlBusiness>(`/api/admin/control/business?${query}`);

  function apply(next: { from: string; to: string }) {
    const length = (Date.parse(next.to) - Date.parse(next.from)) / DAY;
    const wrong = !(length >= 0 && length < 366);
    setDraft(next);
    setInvalid(wrong);
    if (!wrong) setPeriod(next);
  }

  const current = data && !loading ? data : null;
  const figures = (basis: "now" | "period") => current?.metrics.filter((item) => item.basis === basis && !MONEY.has(item.key)) ?? [];

  return (
    <>
      <Panel title={t.period}>
        <form method="post"
          className="flex flex-wrap items-end gap-3"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            apply(draft);
          }}
        >
          {(["from", "to"] as const).map((name) => (
            <label key={name} className="grid gap-1.5 text-sm text-slate-300">
              {t[name]}
              <input
                type="date"
                className="field"
                value={draft[name]}
                aria-invalid={invalid || undefined}
                aria-describedby={invalid ? "control-period-error" : undefined}
                onChange={(event) => setDraft({ ...draft, [name]: event.target.value })}
              />
            </label>
          ))}
          <button type="submit" className={buttonClass("secondary", "sm")}>{t.show}</button>
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((days) => (
              <button
                key={days}
                type="button"
                className={buttonClass("ghost", "sm")}
                onClick={() => apply({ from: daysBefore(today(), Number(days) - 1), to: today() })}
              >
                {t.presets[days]}
              </button>
            ))}
          </div>
        </form>
        {invalid && <p id="control-period-error" role="alert" className="mt-3 text-sm text-amber-200">{t.periodInvalid}</p>}
        {current && (
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-400">
            <span>{fmt(t.computed, { zone: current.timezone, at: formatDateTime(current.generated_at, locale) })}</span>
            <span data-testid="control-excluded">{fmt(t.excluded, { n: current.excluded_demo })}</span>
            <a className="text-cyan-200 underline underline-offset-4" href={`/api/admin/control/business.csv?${query}`} download="figures.csv">{t.exportCsv}</a>
            <button type="button" className="text-cyan-200 underline underline-offset-4" onClick={() => save("figures.json", current)}>{t.exportJson}</button>
          </div>
        )}
      </Panel>

      {loading && <StatsSkeleton />}
      {error && <ErrorState message={error} requestId={errorId} onRetry={reload} />}

      {current && (
        <>
          <Panel title={t.nowTitle}><Figures items={figures("now")} t={t} locale={locale} /></Panel>
          <Panel title={t.periodTitle}><Figures items={figures("period")} t={t} locale={locale} /></Panel>
          <Panel title={t.moneyTitle}>
            <p className="mb-4 text-sm text-slate-400">{t.moneyLead}</p>
            <Figures items={current.metrics.filter((item) => MONEY.has(item.key))} t={t} locale={locale} money />
          </Panel>
          <div className="grid gap-6 xl:grid-cols-2">
            <CohortPanel data={current} t={t} locale={locale} />
            <Panel title={t.gaps.title}>
              {current.gaps.every((gap) => gap.count === 0) ? (
                <p className="text-sm text-slate-400">{t.gaps.none}</p>
              ) : (
                <ul className="grid gap-2 text-sm" data-testid="control-gaps">
                  {current.gaps.filter((gap) => gap.count > 0).map((gap) => (
                    <li key={gap.key} className="flex justify-between gap-4">
                      <span className="text-slate-200">{t.gaps.names[gap.key] ?? gap.key}</span>
                      <span className="tabular-nums text-white">{gap.count}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>
          <Quotations data={current} t={t} locale={locale} />
        </>
      )}
    </>
  );
}

function shown(item: ControlMetric, t: ControlDictionary, locale: Locale): string {
  if (item.status === "no_source") return t.noSource;
  if (item.value === null) return t.noData;
  const tag = locale === "bg" ? "bg-BG" : "en-IE";
  if (item.unit === "eur") return new Intl.NumberFormat(tag, { style: "currency", currency: "EUR", useGrouping: "always" as never }).format(item.value);
  if (item.unit === "minutes") return fmt(t.minutes, { h: Math.floor(item.value / 60), m: Math.round(item.value % 60) });
  return new Intl.NumberFormat(tag).format(item.value);
}

function Figures({ items, t, locale, money = false }: { items: ControlMetric[]; t: ControlDictionary; locale: Locale; money?: boolean }) {
  return (
    <dl className="grid gap-x-6 gap-y-6 sm:grid-cols-2 xl:grid-cols-4">
      {items.map((item) => {
        const text = t.metrics[item.key] ?? { label: item.key, hint: "" };
        const known = item.status === "ok" && item.value !== null;
        return (
          <div key={item.key} className="flex min-w-0 flex-col" data-testid={`metric-${item.key}`}>
            <dt className="text-sm text-slate-300">{text.label}</dt>
            <dd className={cx("mt-1 font-display font-semibold", known ? "text-2xl text-white" : "text-base text-slate-400")}>{shown(item, t, locale)}</dd>
            <dd className="mt-1 text-xs text-slate-400">
              {money && `${item.basis === "now" ? t.now : t.inPeriod}. `}
              {text.hint}
              {item.of !== item.counted && item.status !== "no_source" && ` ${fmt(t.basedOn, { n: item.counted, of: item.of })}`}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

function CohortPanel({ data, t, locale }: { data: ControlBusiness; t: ControlDictionary; locale: Locale }) {
  const cohort = data.cohort;
  const percent = new Intl.NumberFormat(locale === "bg" ? "bg-BG" : "en-IE", { style: "percent", maximumFractionDigits: 1 });
  return (
    <Panel title={t.cohort.title}>
      <p className="text-sm text-slate-400">{fmt(t.cohort.lead, { n: cohort.window_days })}</p>
      <p className="mt-3 text-sm text-slate-200" data-testid="control-cohort">
        {cohort.enquiries === 0
          ? t.cohort.none
          : `${fmt(t.cohort.result, { a: cohort.accepted, b: cohort.enquiries })} ${
              cohort.share === null ? fmt(t.cohort.immature, { n: cohort.window_days }) : fmt(t.cohort.share, { p: percent.format(cohort.share) })
            }`}
      </p>
    </Panel>
  );
}

function Quotations({ data, t, locale }: { data: ControlBusiness; t: ControlDictionary; locale: Locale }) {
  const q = t.quotations;
  return (
    <Panel title={q.title}>
      {data.quotations.length === 0 ? (
        <EmptyState icon="fileText" title={q.empty} />
      ) : (
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={q.title}>
          <table className="w-full min-w-[36rem] text-left text-sm">
            <thead className="text-xs text-slate-400">
              <tr>
                {[q.enquiry, q.version, q.status, q.published, q.validUntil].map((name) => (
                  <th key={name} scope="col" className="pb-2 pr-4 font-normal">{name}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.quotations.map((row) => (
                <tr key={`${row.proposal_id}-${row.version}-${row.published_at}`} className="border-t border-white/[0.06]">
                  <td className="py-2 pr-4 font-mono text-xs text-slate-200">{row.lead_reference}</td>
                  <td className="py-2 pr-4 tabular-nums">{row.version}</td>
                  <td className="py-2 pr-4">{q.statuses[row.status] ?? row.status}</td>
                  <td className="py-2 pr-4">{formatDate(row.published_at, locale)}</td>
                  <td className="py-2 pr-4">{row.valid_until ? formatDate(row.valid_until, locale) : q.noDate}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

function Technical() {
  const { t: dict, locale } = useAdminI18n();
  const t = dict.control;
  const [kind, setKind] = useState("");
  const { data, error, errorId, loading, reload } = useAdminData<ControlTechnical>("/api/admin/control/technical");
  const check = data?.last_check;
  const kinds = Object.keys(check?.findings ?? {});
  const visible = kinds.filter((name) => !kind || name === kind);

  return (
    <>
      <Panel title={t.technical.title}>
        <p className="text-sm text-slate-400">{t.technical.lead}</p>
        {loading && !data && <LoadingState rows={2} />}
        {error && <ErrorState message={error} requestId={errorId} onRetry={reload} />}
        {data && (
          <div className="mt-4 grid gap-4 text-sm" data-testid="control-technical">
            {!check && !data.failed_since && <p className="text-slate-200">{t.technical.never}</p>}
            {data.failed_since && (
              <p role="status" className="text-amber-200">
                {fmt(check ? t.technical.failed : t.technical.failedOnly, { at: formatDateTime(data.failed_since, locale) })}
              </p>
            )}
            {check && (
              <>
                <p className="text-slate-200">
                  {fmt(t.technical.last, { at: formatDateTime(check.finished_at, locale), host: check.host, pages: check.pages })}{" "}
                  {check.problems === 0 ? t.technical.clean : fmt(t.technical.problems, { n: check.problems })}
                </p>
                {check.stale && <p role="status" className="text-amber-200">{fmt(t.technical.stale, { n: check.age_hours })}</p>}
                {kinds.length > 0 && (
                  <>
                    <div className="flex flex-wrap items-end gap-4">
                      <label className="grid gap-1.5 text-slate-300">
                        {t.technical.filter}
                        <select className="field" value={kind} onChange={(event) => setKind(event.target.value)}>
                          <option value="">{t.technical.all}</option>
                          {kinds.map((name) => (
                            <option key={name} value={name}>{t.technical.kinds[name] ?? name}</option>
                          ))}
                        </select>
                      </label>
                      <button type="button" className={buttonClass("secondary", "sm")} onClick={() => save("site-check.json", check)}>
                        {t.technical.exportFindings}
                      </button>
                    </div>
                    {visible.map((name) => (
                      <section key={name}>
                        <h3 className="font-semibold text-white">{t.technical.kinds[name] ?? name}: {check.findings[name].length}</h3>
                        <ul className="mt-2 grid gap-1 font-mono text-xs text-slate-300">
                          {check.findings[name].map((finding) => (
                            <li key={finding} className="break-words">{finding}</li>
                          ))}
                        </ul>
                      </section>
                    ))}
                  </>
                )}
              </>
            )}
            <div>
              <p className="text-slate-400">{t.technical.how}</p>
              <code className="mt-1 block overflow-x-auto rounded-lg bg-black/30 px-3 py-2 text-xs text-slate-200" tabIndex={0}>{CHECK_COMMAND}</code>
            </div>
          </div>
        )}
      </Panel>
      {data && (
        <Panel title={t.modules.title}>
          <p className="mb-4 text-sm text-slate-400">{t.modules.lead}</p>
          <ul className="grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2" data-testid="control-modules">
            {data.modules.map((module) => (
              <li key={module.key} className="flex justify-between gap-4 border-b border-white/[0.06] pb-2">
                <span className="text-slate-200">{t.modules.names[module.key] ?? module.key}</span>
                <span className={module.enabled ? "text-emerald-300" : "text-slate-400"}>{module.enabled ? t.modules.on : t.modules.off}</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}
