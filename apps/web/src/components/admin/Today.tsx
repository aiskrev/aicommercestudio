"use client";

import Link from "next/link";
import { useState } from "react";

import { useAdminI18n } from "@/components/admin/AdminI18n";
import { AdminPageHeader } from "@/components/admin/AdminShell";
import type { Person } from "@/components/admin/Crm";
import { EmptyState, ErrorState, LoadingState, Panel, StatusBadge } from "@/components/admin/ui";
import { Button, cx } from "@/components/ui/primitives";
import { fmt } from "@/i18n/admin";
import { todayTexts } from "@/i18n/admin/today";
import type { LeadStatus } from "@/lib/admin-types";
import { duration, plainDate, reasonText, TODAY_GROUPS, type TodayItem, type TodayScreen, workingTime } from "@/lib/crm-today";
import { formatDateTime } from "@/lib/format";
import { routes } from "@/lib/routes";
import { useAdminData } from "@/lib/use-admin-data";

const TONE: Record<string, string> = {
  unassigned_new: "border-l-cyan-400",
  overdue: "border-l-rose-400",
  quotation_expiring: "border-l-amber-400",
  waiting_team: "border-l-violet-400",
  missing_next_step: "border-l-slate-400",
  waiting_client: "border-l-slate-600",
};

/**
 * The open enquiries by what they need today (docs/ADMIN_CRM.md). The server groups them and gives the reasons; this
 * page only shows them. Nothing on it sends a message or changes a record.
 */
export function Today() {
  const { locale } = useAdminI18n();
  const t = todayTexts[locale];
  const [owner, setOwner] = useState("");
  const people = useAdminData<Person[]>("/api/admin/crm/admins");
  const { data, error, errorId, loading, reload } = useAdminData<TodayScreen>(`/api/admin/crm/today${owner ? `?owner=${owner}` : ""}`);

  return (
    <>
      <AdminPageHeader
        title={t.title}
        description={t.lead}
        actions={
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm">
              <span>{t.ownerFilter.label}</span>
              <select className="field w-auto" value={owner} onChange={(event) => setOwner(event.target.value)}>
                <option value="">{t.ownerFilter.all}</option>
                <option value="me">{t.ownerFilter.mine}</option>
                <option value="none">{t.ownerFilter.none}</option>
                {people.data?.map((person) => (
                  <option key={person.id} value={person.id}>
                    {person.name}
                  </option>
                ))}
              </select>
            </label>
            <Button type="button" size="sm" variant="secondary" icon="refresh" disabled={loading} onClick={reload}>
              {t.reload}
            </Button>
          </div>
        }
      />
      {error && !data ? (
        <ErrorState message={error} requestId={errorId} onRetry={reload} />
      ) : !data ? (
        <LoadingState />
      ) : (
        <div className="grid gap-6" data-testid="today" aria-busy={loading}>
          {error && <ErrorState message={error} requestId={errorId} onRetry={reload} />}
          <p className="text-sm text-slate-400" role="status">
            {fmt(t.updated, { time: formatDateTime(data.generated_at, locale) })}
          </p>
          <nav aria-label={t.title}>
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {TODAY_GROUPS.map((group) => (
                <li key={group}>
                  <a href={`#today-${group}`} className={cx("flex items-baseline justify-between gap-3 rounded-lg border border-l-4 border-white/[0.08] p-3 text-sm hover:bg-white/[0.04]", TONE[group])} data-count={group}>
                    <span>{t.groups[group]}</span>
                    <span className="text-2xl font-semibold">{data.counts[group] ?? 0}</span>
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          {data.total === 0 ? (
            <EmptyState icon="check" title={t.nothing.title} description={t.nothing.text} />
          ) : (
            TODAY_GROUPS.map((group) => <Group key={group} group={group} items={data.items.filter((item) => item.group === group)} count={data.counts[group] ?? 0} />)
          )}
          {data.truncated && <p className="text-sm text-amber-200">{fmt(t.truncated, { count: data.items.length })}</p>}
          <div className="grid gap-6 xl:grid-cols-2">
            <FirstReplies stats={data.first_reply} />
            <ScheduleInfo schedule={data.schedule} />
          </div>
        </div>
      )}
    </>
  );
}

function Group({ group, items, count }: { group: string; items: TodayItem[]; count: number }) {
  const { locale } = useAdminI18n();
  const t = todayTexts[locale];
  return (
    <section id={`today-${group}`} aria-labelledby={`today-${group}-title`} className="scroll-mt-6" data-group={group}>
      <h2 id={`today-${group}-title`} className="text-lg font-semibold">
        {t.groups[group]} <span className="text-slate-400">({count})</span>
      </h2>
      {count === 0 ? (
        <p className="mt-2 text-sm text-slate-400">{t.empty}</p>
      ) : (
        <ul className="mt-3 grid gap-3">
          {items.map((item) => (
            <Row key={item.lead_id} item={item} />
          ))}
        </ul>
      )}
    </section>
  );
}

function Row({ item }: { item: TodayItem }) {
  const { labels, locale } = useAdminI18n();
  const t = todayTexts[locale];
  const reply = item.first_reply;
  return (
    <li className={cx("grid gap-2 rounded-lg border border-l-4 border-white/[0.08] p-4 text-sm", TONE[item.group])} data-lead={item.lead_reference}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Link href={routes.adminLead(item.lead_id)} className="font-semibold text-cyan-300 underline">
          #{item.lead_reference}
        </Link>
        <span>{(labels.service as Record<string, string>)[item.lead_service] ?? item.lead_service}</span>
        <StatusBadge status={item.lead_status as LeadStatus} />
      </div>
      <ul className="grid list-disc gap-1 break-words pl-5 text-slate-200" data-testid="today-reasons">
        {item.reasons.map((reason, index) => (
          <li key={`${reason.code}-${index}`}>{reasonText(reason, locale)}</li>
        ))}
      </ul>
      <p className="text-xs text-slate-400">
        {fmt(t.received, { at: formatDateTime(item.received_at, locale) })} · {item.owner?.name ?? t.noOwner} · {fmt(t.reply[reply.state], { working: workingTime(reply.working_minutes ?? 0, locale) })}
      </p>
    </li>
  );
}

function FirstReplies({ stats }: { stats: TodayScreen["first_reply"] }) {
  const { locale } = useAdminI18n();
  const t = todayTexts[locale].stats;
  const rows: [string, string | number][] = [
    [t.replied, stats.replied],
    [t.waiting, stats.waiting],
    [t.not_recorded, stats.not_recorded],
    [t.median, stats.median_working_minutes === null ? t.none : workingTime(stats.median_working_minutes, locale)],
    [t.medianElapsed, stats.median_elapsed_minutes === null ? t.none : duration(stats.median_elapsed_minutes, locale)],
  ];
  return (
    <Panel title={t.title}>
      <p className="text-sm text-slate-400">{fmt(t.lead, { days: stats.period_days })}</p>
      <dl className="mt-4 grid gap-1 text-sm" data-testid="today-first-reply">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 border-b border-white/[0.06] py-1">
            <dt>{label}</dt>
            <dd className="text-right font-medium">{value}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

function ScheduleInfo({ schedule }: { schedule: TodayScreen["schedule"] }) {
  const { locale } = useAdminI18n();
  const t = todayTexts[locale].schedule;
  return (
    <Panel title={t.title}>
      <div className="grid gap-3 text-sm" data-testid="today-schedule">
        <p>{schedule.holiday ? fmt(t.holiday, { name: schedule.holiday[locale] }) : schedule.working_day ? t.today : t.dayOff}</p>
        <dl className="grid gap-1">
          {schedule.hours.map((windows, index) => (
            <div key={t.days[index]} className="flex justify-between gap-4">
              <dt>{t.days[index]}</dt>
              <dd className="text-slate-300">{windows.length ? windows.map(([start, end]) => `${start}–${end}`).join(", ") : t.closed}</dd>
            </div>
          ))}
        </dl>
        <p className="text-slate-400">{fmt(t.zone, { zone: schedule.timezone })}</p>
        {schedule.next_holidays.length > 0 && (
          <p className="text-slate-400">
            {t.next}: {schedule.next_holidays.map((day) => `${day[locale]} (${plainDate(day.on, locale)})`).join(", ")}
          </p>
        )}
        {!schedule.holidays_known && <p className="text-amber-200">{t.unknown}</p>}
        <p className="text-xs text-slate-400">{t.note}</p>
      </div>
    </Panel>
  );
}
