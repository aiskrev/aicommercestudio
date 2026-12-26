"use client";

import { useCallback, useEffect, useState } from "react";

import { ValueReportView } from "@/components/reports/ValueReportView";
import type { Locale } from "@/i18n/config";
import { fillText } from "@/i18n/project-delivery";
import { valueReportTexts } from "@/i18n/value-report";
import { type ReportPayload, type ReportVersion, reportDate, reportMonth } from "@/lib/value-report";

type Full = ReportVersion & { payload: ReportPayload };

/**
 * The monthly reports the team approved for the signed-in organisation. Rendered only while the server says that
 * reports exist. `onEnded` is called when the session is over, so that the portal empties itself.
 */
export function PortalReports({ locale, request, onEnded }: { locale: Locale; request: (path: string) => Promise<Response>; onEnded: () => void }) {
  const t = valueReportTexts[locale].list;
  const [rows, setRows] = useState<ReportVersion[] | null>(null);
  const [open, setOpen] = useState<Full | null>(null);
  const [failed, setFailed] = useState(false);

  const read = useCallback(
    async <T,>(path: string): Promise<T | null> => {
      setFailed(false);
      try {
        const response = await request(path);
        if (response.ok) return (await response.json()) as T;
        if (response.status === 401) onEnded();
        else setFailed(true);
      } catch {
        setFailed(true);
      }
      return null;
    },
    [request, onEnded],
  );
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void read<ReportVersion[]>("/reports").then(setRows);
  }, [read]);

  const show = async (row: ReportVersion) => setOpen(await read<Full>(`/reports/${row.period}/versions/${row.version}`));
  const isOpen = (row: ReportVersion) => open?.period === row.period && open.version === row.version;

  return (
    <div className="grid min-w-0 gap-4" data-testid="portal-reports">
      <p className="text-sm text-fg-muted">{t.lead}</p>
      {failed && <p role="alert" className="text-sm text-danger">{t.failed}</p>}
      {!rows && !failed && <p role="status" className="text-sm text-fg-muted">{t.loading}</p>}
      {rows?.length === 0 && <p className="text-sm text-fg-muted">{t.empty}</p>}
      {rows && rows.length > 0 && (
        <ul className="grid gap-2 text-sm">
          {rows.map((row) => (
            <li key={`${row.period}-${row.version}`} data-status={row.status} className="grid gap-0.5 text-fg-secondary">
              <button
                type="button"
                className="justify-self-start text-left text-brand hover:underline"
                aria-pressed={isOpen(row)}
                aria-label={fillText(t.open, { month: reportMonth(row.period, locale), version: row.version })}
                onClick={() => void show(row)}
              >
                {reportMonth(row.period, locale)} · {fillText(t.version, { version: row.version })}
              </button>
              <span className="text-xs text-fg-muted">
                {row.superseded_at ? fillText(t.superseded, { date: reportDate(row.superseded_at, locale) }) : fillText(t.approved, { date: reportDate(row.approved_at, locale) })}
              </span>
            </li>
          ))}
        </ul>
      )}
      {open && (
        <section className="grid min-w-0 gap-4 border-t border-line-subtle pt-4" aria-label={`${reportMonth(open.period, locale)}, ${fillText(t.version, { version: open.version })}`} data-testid="portal-report">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-semibold text-fg">
              {reportMonth(open.period, locale)}, {fillText(t.version, { version: open.version })}
            </h3>
            <button type="button" className="btn btn-sm btn-secondary" onClick={() => setOpen(null)}>{t.close}</button>
          </div>
          {open.status === "superseded" && <p role="note" className="rounded-lg border border-line-strong bg-surface-1 px-4 py-3 text-sm text-fg-secondary">{t.old}</p>}
          {open.correction_reason && <p className="text-sm text-fg-secondary">{fillText(t.reason, { reason: open.correction_reason })}</p>}
          <ValueReportView locale={locale} report={open.payload} level={4} />
        </section>
      )}
    </div>
  );
}
