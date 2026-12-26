import { ValueReportView } from "@/components/reports/ValueReportView";
import type { Locale } from "@/i18n/config";
import { valueReportTexts } from "@/i18n/value-report";
import example from "@/lib/value-report-example.json";
import type { ReportPayload } from "@/lib/value-report";

/**
 * The public example of the monthly report. Its data is invented and is the output of the same function that makes the
 * real reports (apps/api/tests/test_value_report.py); the label stays outside the closed part, so it is always read.
 */
export function ValueReportExample({ locale }: { locale: Locale }) {
  const t = valueReportTexts[locale];
  return (
    <div className="mt-12 grid gap-4" data-testid="value-report-example">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="t-h3">{t.example.title}</h3>
        <span className="badge badge-warning">{t.synthetic}</span>
      </div>
      <p className="max-w-3xl text-fg-secondary">{t.example.lead}</p>
      <details className="rounded-[var(--radius-lg)] border border-line-subtle p-4 sm:p-5">
        <summary className="cursor-pointer font-semibold text-fg">{t.example.open}</summary>
        <div className="mt-6">
          <ValueReportView locale={locale} report={example[locale] as ReportPayload} level={4} />
        </div>
      </details>
    </div>
  );
}
