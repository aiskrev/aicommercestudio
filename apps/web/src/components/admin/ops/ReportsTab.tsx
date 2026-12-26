"use client";

import { type Dispatch, type FormEvent, type ReactNode, type SetStateAction, useId, useState } from "react";

import { useAdminI18n } from "@/components/admin/AdminI18n";
import { ADMIN_REPORT_STYLES } from "@/components/admin/ops/report-styles";
import { ActionError, Button, Field, fill, fmtDate, TONE } from "@/components/admin/ops/shared";
import { EmptyState, ErrorState, LoadingState, Panel, Pill } from "@/components/admin/ui";
import { useVersionedForm } from "@/components/admin/use-versioned-form";
import { ValueReportView } from "@/components/reports/ValueReportView";
import { adminReportTexts } from "@/i18n/admin/value-report";
import { adminFetch, ApiError } from "@/lib/admin-api";
import { useAdminData } from "@/lib/use-admin-data";
import { type ReportPayload, reportMonth } from "@/lib/value-report";
import { fromForm, previousMonth, type ReportForm, type ReportInputs, toForm } from "@/lib/value-report-inputs";

type Summary = {
  id: string;
  period: string;
  version: number;
  status: "draft" | "approved" | "superseded";
  complete: boolean;
  generated_at: string;
  approved_at: string | null;
  correction_reason: string | null;
  lock_version: number;
  late_records: number;
};
type Report = Summary & { inputs: ReportInputs; payload: ReportPayload; prepared_by: string | null; approved_by: string | null };

const STATUS_TONE = { draft: TONE.warn, approved: TONE.ok, superseded: TONE.muted } as const;

/** Monthly value reports (docs/VALUE_REPORT.md): operators prepare them, reviewers approve what the client reads. */
export function ReportsTab({ base, permissions }: { base: string; permissions: string[] }) {
  const { locale } = useAdminI18n();
  const t = adminReportTexts[locale];
  const write = permissions.includes("reports.write");
  const list = useAdminData<Summary[]>(`${base}/reports`);
  const [report, setReport] = useState<Report | null>(null);
  const [month, setMonth] = useState(() => previousMonth(new Date()));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  /** Every action answers with the whole report, which replaces the one on the screen. */
  async function run(path: string, method: "GET" | "POST" | "PUT" = "GET", body?: object): Promise<Report | null> {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const next = await adminFetch<Report>(`${base}/reports${path}`, body ? { method, body: JSON.stringify(body) } : { method });
      setReport(next);
      if (method !== "GET") list.reload();
      return next;
    } catch (reason) {
      if (!(reason instanceof ApiError)) setError(t.failed);
      else setError(t.errors[reason.code] ?? (reason.status === 403 ? t.forbidden : reason.status === 422 ? t.invalid : reason.message));
      return null;
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-6" data-testid="ops-reports">
      <Panel title={t.title}>
        <p className="mb-4 text-sm text-slate-400">{t.lead}</p>
        {write && (
          <form method="post"
            className="mb-4 flex flex-wrap items-end gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void run("", "POST", { period: month });
            }}
          >
            <Field label={t.month}>
              <input className="field" type="month" required value={month} onChange={(event) => setMonth(event.target.value)} />
            </Field>
            <Button type="submit" variant="primary" busy={busy}>{t.prepare}</Button>
          </form>
        )}
        {list.error && <ErrorState message={list.error} onRetry={list.reload} />}
        {!list.data && !list.error && <LoadingState rows={2} />}
        {list.data?.length === 0 && <EmptyState icon="chart" title={t.none} />}
        <ul className="grid gap-2 text-sm" data-testid="ops-report-list">
          {list.data?.map((row) => (
            <li key={row.id}>
              <button
                type="button"
                aria-pressed={report?.id === row.id}
                aria-label={fill(t.open, { month: reportMonth(row.period, locale), version: row.version })}
                className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.06] px-3 py-2 text-left hover:border-white/20"
                onClick={() => void run(`/${row.id}`)}
              >
                <span className="text-white">{reportMonth(row.period, locale)}, {fill(t.version, { version: row.version })}</span>
                <Pill tone={STATUS_TONE[row.status]}>{t.statuses[row.status]}</Pill>
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-3"><ActionError message={error} /></div>
      </Panel>

      {report && (
        <OpenReport
          key={report.id}
          report={report}
          permissions={permissions}
          busy={busy}
          saved={saved}
          run={run}
          onSaved={() => setSaved(true)}
        >
          <Panel title={t.preview}>
            <ValueReportView locale={locale} report={report.payload} styles={ADMIN_REPORT_STYLES} />
          </Panel>
        </OpenReport>
      )}
    </div>
  );
}

type OpenReportProps = {
  report: Report;
  permissions: string[];
  busy: boolean;
  saved: boolean;
  run: (path: string, method: "POST" | "PUT", body: object) => Promise<Report | null>;
  onSaved: () => void;
  /** The preview; it comes from outside, so typing in the form does not draw it again. */
  children: ReactNode;
};

/** One report. Its entered data outlives a new version of the report; no action uses the old data while there is unsaved input. */
function OpenReport({ report, permissions, busy, saved, run, onSaved, children }: OpenReportProps) {
  const { locale } = useAdminI18n();
  const t = adminReportTexts[locale];
  const write = permissions.includes("reports.write");
  const form = useVersionedForm(report.lock_version, toForm(report.inputs));
  const unsaved = useId();
  const describedBy = form.dirty ? unsaved : undefined;
  const step = (name: "regenerate" | "approve") => void run(`/${report.id}/${name}`, "POST", { expected_version: report.lock_version });

  async function save(inputs: ReportInputs) {
    const next = await run(`/${report.id}`, "PUT", { expected_version: form.version, inputs });
    if (!next) return;
    form.commit(next.lock_version, toForm(next.inputs));
    onSaved();
  }

  return (
    <div className="grid gap-6" data-testid="ops-report" data-status={report.status}>
      <Panel title={`${reportMonth(report.period, locale)}, ${fill(t.version, { version: report.version })} · ${t.statuses[report.status]}`}>
        <div className="grid gap-3 text-sm text-slate-300">
          <p>{fill(t.prepared, { date: fmtDate(report.generated_at, locale), who: report.prepared_by ?? "—" })}</p>
          {report.approved_at && <p>{fill(t.approvedBy, { date: fmtDate(report.approved_at, locale), who: report.approved_by ?? "—" })}</p>}
          {report.correction_reason && <p>{fill(t.reason, { reason: report.correction_reason })}</p>}
          {report.late_records > 0 && (
            <p role="note" className="text-amber-200">{fill(report.status === "draft" ? t.late : t.lateApproved, { count: report.late_records })}</p>
          )}
          {report.status === "draft" && (
            <>
              <p className="text-slate-400">{report.complete ? t.approveHint : t.notFinished}</p>
              <div className="flex flex-wrap gap-2">
                {write && <Button busy={busy} disabled={form.dirty} describedBy={describedBy} onClick={() => step("regenerate")}>{t.regenerate}</Button>}
                {permissions.includes("reports.approve") && (
                  <Button variant="primary" busy={busy} disabled={!report.complete || report.late_records > 0 || form.dirty} describedBy={describedBy} onClick={() => step("approve")}>{t.approve}</Button>
                )}
              </div>
              {form.dirty && <p id={unsaved} className="text-amber-200">{t.unsaved}</p>}
            </>
          )}
          {report.status === "approved" && write && <Correction busy={busy} onSend={(reason) => run(`/${report.id}/correction`, "POST", { reason })} />}
          {saved && !form.dirty && <p role="status" className="text-emerald-200">{t.saved}</p>}
        </div>
      </Panel>
      {report.status === "draft" && write && (
        <InputsForm form={form.value} setForm={form.setValue} dirty={form.dirty} busy={busy} onSave={save} onDiscard={form.discard} />
      )}
      {children}
    </div>
  );
}

function Correction({ busy, onSend }: { busy: boolean; onSend: (reason: string) => Promise<unknown> }) {
  const { locale } = useAdminI18n();
  const t = adminReportTexts[locale];
  const [reason, setReason] = useState("");
  return (
    <form method="post"
      className="grid max-w-xl gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        void onSend(reason.trim());
      }}
    >
      <Field label={t.correctReason}>
        <textarea className="field" rows={2} required minLength={5} maxLength={500} value={reason} onChange={(event) => setReason(event.target.value)} />
      </Field>
      <div><Button type="submit" busy={busy}>{t.correct}</Button></div>
    </form>
  );
}

type InputsFormProps = {
  form: ReportForm;
  setForm: Dispatch<SetStateAction<ReportForm>>;
  dirty: boolean;
  busy: boolean;
  onSave: (inputs: ReportInputs) => Promise<void>;
  onDiscard: () => void;
};

function InputsForm({ form, setForm, dirty, busy, onSave, onDiscard }: InputsFormProps) {
  const { locale } = useAdminI18n();
  const t = adminReportTexts[locale];
  const [problem, setProblem] = useState<string | null>(null);
  const part = <K extends keyof ReportForm>(key: K, change: Partial<ReportForm[K]>) => setForm((current) => ({ ...current, [key]: { ...(current[key] as object), ...change } }));

  function save(event: FormEvent) {
    event.preventDefault();
    const result = fromForm(form);
    if (result.problems) {
      setProblem(result.problems.map(({ field, line }) => fill(line ? t.problemLine : t.problem, { field: t.fields[field], line: line ?? "" })).join(" "));
      return;
    }
    setProblem(null);
    void onSave(result.inputs);
  }

  const group = "grid gap-3 rounded-lg border border-white/[0.08] p-3 sm:grid-cols-3";
  const legend = "px-1 text-sm font-medium text-white";
  const count = (label: string, value: string, change: (value: string) => void, max = 9) => (
    <Field label={label}>
      <input className="field" inputMode="numeric" pattern="\d*" maxLength={max} value={value} onChange={(event) => change(event.target.value)} />
    </Field>
  );
  const source = (value: string, change: (value: string) => void) => (
    <div className="sm:col-span-3">
      <Field label={t.source}>
        <input className="field" maxLength={160} value={value} onChange={(event) => change(event.target.value)} />
      </Field>
    </div>
  );

  return (
    <Panel title={t.inputs}>
      <form method="post" onSubmit={save} className="grid gap-4" data-testid="report-inputs">
        {(["incidents", "runs"] as const).map((key) => (
          <fieldset key={key} className={group} data-field={key}>
            <legend className={legend}>{t.fields[key]}</legend>
            {source(form[key].source, (value) => part(key, { source: value }))}
            {count(t.from, form[key].from, (value) => part(key, { from: value }), 2)}
            {count(t.to, form[key].to, (value) => part(key, { to: value }), 2)}
          </fieldset>
        ))}
        <fieldset className={group} data-field="availability">
          <legend className={legend}>{t.fields.availability}</legend>
          {source(form.availability.source, (value) => part("availability", { source: value }))}
          {count(t.observed, form.availability.observed, (value) => part("availability", { observed: value }), 5)}
          {count(t.down, form.availability.down, (value) => part("availability", { down: value }), 5)}
          <Field label={t.checked}>
            <input className="field" type="date" value={form.availability.checked} onChange={(event) => part("availability", { checked: event.target.value })} />
          </Field>
        </fieldset>
        <fieldset className={group} data-field="review">
          <legend className={legend}>{t.fields.review}</legend>
          {source(form.review.source, (value) => part("review", { source: value }))}
          {count(t.reviewed, form.review.reviewed, (value) => part("review", { reviewed: value }))}
          {count(t.rejected, form.review.rejected, (value) => part("review", { rejected: value }))}
        </fieldset>
        {(["tasks", "checks", "costs"] as const).map((key) => (
          <fieldset key={key} className="grid gap-3 rounded-lg border border-white/[0.08] p-3" data-field={key}>
            <legend className={legend}>{t.fields[key]}</legend>
            <label className="flex items-start gap-2 text-sm text-slate-300">
              <input type="checkbox" className="mt-1" checked={form[key].complete} onChange={(event) => part(key, { complete: event.target.checked })} />
              <span>{t.complete}</span>
            </label>
            <Field label={t.formats[key]} hint={t.completeHint}>
              <textarea className="field font-mono" rows={4} value={form[key].text} onChange={(event) => part(key, { text: event.target.value })} />
            </Field>
          </fieldset>
        ))}
        {(["next", "limits"] as const).map((key) => (
          <Field key={key} label={t.fields[key]} hint={t.formats.lines}>
            <textarea className="field" rows={3} value={form[key]} onChange={(event) => setForm((current) => ({ ...current, [key]: event.target.value }))} />
          </Field>
        ))}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="primary" busy={busy}>{t.save}</Button>
          {dirty && (
            <Button
              busy={busy}
              onClick={() => {
                setProblem(null);
                onDiscard();
              }}
            >
              {t.discard}
            </Button>
          )}
        </div>
        <ActionError message={problem} />
      </form>
    </Panel>
  );
}
