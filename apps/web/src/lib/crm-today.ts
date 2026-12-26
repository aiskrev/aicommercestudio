/** What the day screen and the replies panel read from the admin API (app/crm/schemas.py). */
import { todayTexts } from "@/i18n/admin/today";
import type { Locale } from "@/i18n/config";
import { formatDateTime } from "@/lib/format";

export const TODAY_GROUPS = ["unassigned_new", "overdue", "quotation_expiring", "waiting_team", "missing_next_step", "waiting_client"] as const;
export const CHANNELS = ["email", "phone", "meeting", "other"] as const;

export type TodayGroup = (typeof TODAY_GROUPS)[number];
export type Channel = (typeof CHANNELS)[number];
export type Side = "client" | "team";
export type WorkKind = "reply" | "client_reply" | "correction" | "undo" | "question";

export interface CrmFeatures {
  today: boolean;
  proposal_documents: boolean;
}

export interface FirstReply {
  state: "replied" | "waiting" | "not_recorded";
  at: string | null;
  channel: Channel | null;
  elapsed_minutes: number | null;
  working_minutes: number | null;
}

export interface TodayReason {
  code: string;
  on: string | null;
  at: string | null;
  detail: string | null;
}

export interface TodayItem {
  lead_id: string;
  lead_reference: string;
  lead_service: string;
  lead_status: string;
  received_at: string;
  owner: { id: string; name: string } | null;
  group: string;
  reasons: TodayReason[];
  waiting_on: Side | null;
  since: string;
  first_reply: FirstReply;
  version: number;
}

export interface TodayHoliday {
  on: string;
  bg: string;
  en: string;
}

export interface TodayScreen {
  day: string;
  generated_at: string;
  schedule: {
    timezone: string;
    hours: [string, string][][];
    working_day: boolean;
    holiday: TodayHoliday | null;
    next_holidays: TodayHoliday[];
    holidays_known: boolean;
    quotation_expiring_days: number;
  };
  counts: Record<string, number>;
  total: number;
  items: TodayItem[];
  truncated: boolean;
  first_reply: {
    period_days: number;
    enquiries: number;
    replied: number;
    waiting: number;
    not_recorded: number;
    median_elapsed_minutes: number | null;
    median_working_minutes: number | null;
  };
}

export interface WorkEvent {
  number: number;
  kind: WorkKind;
  channel: Channel | null;
  occurred_at: string | null;
  waiting_on: Side | null;
  until: string | null;
  undoes: number | null;
  undone: boolean;
  text: string | null;
  actor: string | null;
  created_at: string;
}

export interface LeadWorkState {
  version: number;
  open: boolean;
  received_at: string;
  waiting_on: Side | null;
  correction: { number: number; waiting_on: Side; until: string | null; reason: string } | null;
  first_reply: FirstReply;
  events: WorkEvent[];
}

export interface QuestionDraft {
  locale: Locale;
  questions: { code: string; source: string; text: string }[];
  text: string;
}

/** A calendar date (`2026-12-26`) as people write it. It has no time, so no time zone can move it. */
export function plainDate(value: string, locale: Locale): string {
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  return new Intl.DateTimeFormat(locale === "bg" ? "bg-BG" : "en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(year, month - 1, day)));
}

/** Minutes in the two largest units that say something: „2 ч 5 мин“, „3 дни 4 ч“. A day is 24 hours. */
export function duration(minutes: number, locale: Locale): string {
  const t = todayTexts[locale].duration;
  const total = Math.max(0, Math.round(minutes));
  const days = Math.floor(total / 1440);
  const parts: [number, string][] = [
    [days, days === 1 ? t.day : t.days],
    [Math.floor((total % 1440) / 60), t.hours],
    [total % 60, t.minutes],
  ];
  const first = parts.findIndex(([value]) => value > 0);
  if (first === -1) return t.minutes.replace("{n}", "0");
  return parts
    .slice(first, first + 2)
    .filter(([value]) => value > 0)
    .map(([value, unit]) => unit.replace("{n}", String(value)))
    .join(" ");
}

/** Working time is counted in hours: a "day" of it would be read as eight hours by one person and 24 by another. */
export function workingTime(minutes: number, locale: Locale): string {
  const t = todayTexts[locale].duration;
  const total = Math.max(0, Math.round(minutes));
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  return [hours > 0 ? t.hours.replace("{n}", String(hours)) : "", rest > 0 || hours === 0 ? t.minutes.replace("{n}", String(rest)) : ""].filter(Boolean).join(" ");
}

/** The sentence for one reason. An unknown code is shown as stored, so a newer API never leaves an empty line. */
export function reasonText(reason: TodayReason, locale: Locale): string {
  const t = todayTexts[locale];
  const template = t.reasons[reason.code];
  if (!template) return [reason.code, reason.detail].filter(Boolean).join(": ");
  const on = reason.on ? plainDate(reason.on, locale) : "—";
  // The text people typed goes in last: a brace in it is not a placeholder.
  const sentence = template.replace("{on}", on).replace("{at}", reason.at ? formatDateTime(reason.at, locale) : "—").replace("{detail}", () => reason.detail ?? "—");
  return reason.on && (reason.code === "set_by_hand" || reason.code === "work_planned") ? `${sentence} (${t.plannedOn.replace("{on}", on)})` : sentence;
}

/** `datetime-local` value of a moment on this device, to the minute. */
export function localInput(moment: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${moment.getFullYear()}-${pad(moment.getMonth() + 1)}-${pad(moment.getDate())}T${pad(moment.getHours())}:${pad(moment.getMinutes())}`;
}
