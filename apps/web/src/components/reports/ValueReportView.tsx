import { Fragment, type ReactNode } from "react";

import type { Locale } from "@/i18n/config";
import { fillText } from "@/i18n/project-delivery";
import { valueReportTexts } from "@/i18n/value-report";
import { type MetricKey, metricBasis, metricValue, type ReportMetric, type ReportPayload, reportDate, reportMoney } from "@/lib/value-report";

const GROUPS: { key: "support" | "reliability" | "ai"; metrics: MetricKey[] }[] = [
  { key: "support", metrics: ["tasks_done", "changes_released", "checks_passed", "support_cost"] },
  { key: "reliability", metrics: ["incidents", "incidents_resolved", "incidents_open_at_end", "time_to_resolve", "availability"] },
  { key: "ai", metrics: ["ai_runs", "ai_success_rate", "ai_failures", "human_reviews", "human_rejections", "ai_cost_total", "cost_per_success"] },
];
export interface ReportStyles {
  card: string;
  strong: string;
  text: string;
  muted: string;
  note: string;
}
const SITE: ReportStyles = {
  card: "rounded-[var(--radius-lg)] border border-line-subtle bg-surface-1 p-4",
  strong: "text-fg",
  text: "text-fg-secondary",
  muted: "text-fg-muted",
  note: "border-line-strong bg-surface-1 text-fg-secondary",
};

/**
 * One monthly report as the client reads it; also the staff preview and the invented example of the public page. The
 * headings start at `level`, so that the report fits the page around it.
 */
export function ValueReportView({ locale, report, styles: s = SITE, level = 3 }: { locale: Locale; report: ReportPayload; styles?: ReportStyles; level?: 3 | 4 }) {
  const t = valueReportTexts[locale];
  const Heading = `h${level}` as "h3" | "h4";
  const date = (value: string) => reportDate(value, locale);

  const list = (title: string, items: ReactNode[]) =>
    items.length > 0 && (
      <section className="grid gap-2">
        <Heading className={`font-semibold ${s.strong}`}>{title}</Heading>
        <ul className={`grid list-disc gap-1 pl-5 text-sm ${s.text}`}>
          {items.map((item, index) => (
            <li key={index}>{item}</li>
          ))}
        </ul>
      </section>
    );

  function row(metric: ReportMetric, index: number) {
    const text = t.metrics[metric.key];
    const value = metricValue(metric, locale);
    const basis = metricBasis(metric, locale);
    const facts = [
      metric.source && fillText(t.source, { source: t.sources[metric.source] ?? metric.source }),
      metric.covered_from && metric.covered_to && fillText(t.covered, { from: date(metric.covered_from), to: date(metric.covered_to) }),
      metric.as_of && fillText(t.asOf, { date: date(metric.as_of) }),
    ].filter((line): line is string => Boolean(line));
    return (
      <div key={`${metric.key}-${index}`} className={`grid content-start gap-1 ${s.card}`} data-metric={metric.key} data-state={metric.state}>
        <dt className={`text-sm font-medium ${s.text}`}>{text.name}</dt>
        <dd className={`font-semibold ${value === null ? `text-base ${s.muted}` : `text-2xl tabular-nums ${s.strong}`}`} data-value>
          {value ?? t.states[metric.state]}
        </dd>
        {value !== null && metric.state === "partial" && <dd className={`text-sm font-medium ${s.text}`}>{t.states.partial}</dd>}
        {metric.reason && <dd className={`text-sm ${s.text}`}>{t.reasons[metric.reason]}</dd>}
        {basis && <dd className={`text-sm ${s.text}`}>{basis}</dd>}
        <dd className={`text-sm ${s.muted}`}>{text.definition}</dd>
        {facts.length > 0 && (
          <dd className={`text-xs ${s.muted}`}>
            {facts.map((line) => (
              <span key={line} className="block">{line}</span>
            ))}
          </dd>
        )}
      </div>
    );
  }

  return (
    <div className="grid min-w-0 gap-8 [overflow-wrap:anywhere]" data-testid="value-report" data-period={report.period}>
      <div className="grid gap-3">
        {report.synthetic && (
          <p className={`rounded-lg border px-4 py-3 text-sm ${s.note}`} role="note" data-testid="value-report-synthetic">
            <strong>{t.synthetic}.</strong> {t.syntheticNote}
          </p>
        )}
        <p className={`text-sm ${s.text}`}>{fillText(t.period, { from: date(report.starts_on), to: date(report.ends_on) })}</p>
        {!report.complete && <p className={`text-sm font-medium ${s.text}`}>{t.incomplete}</p>}
      </div>
      {GROUPS.map((group) => (
        <section key={group.key} className="grid gap-3">
          <Heading className={`font-semibold ${s.strong}`}>{t.groups[group.key]}</Heading>
          <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {group.metrics.map((key) => (
              <Fragment key={key}>{report.metrics.filter((metric) => metric.key === key).map(row)}</Fragment>
            ))}
          </dl>
        </section>
      ))}
      {list(
        t.incidents,
        report.incidents.map((item) =>
          [
            fillText(t.incidentLine, item),
            fillText(t.severity, { level: item.severity.replace(/\D/g, "") }),
            fillText(t.detected, { date: date(item.detected_on) }),
            item.resolved_on ? fillText(t.resolved, { date: date(item.resolved_on) }) : t.open,
          ].join(", "),
        ),
      )}
      {list(t.tasks, report.tasks.map((item) => `${item.title} (${date(item.done_on)})`))}
      {list(t.checks, report.checks.map((item) => `${item.title}: ${item.passed ? t.passed : t.failed} (${date(item.checked_on)})`))}
      {list(t.costs, report.support_costs.map((item) => `${item.title}: ${reportMoney(item.amount, item.currency, locale)}`))}
      {list(t.next, report.next_actions)}
      {list(t.limitations, report.limitations)}
      {report.duplicates_ignored > 0 && <p className={`text-xs ${s.muted}`}>{fillText(t.duplicates, { count: report.duplicates_ignored })}</p>}
    </div>
  );
}
