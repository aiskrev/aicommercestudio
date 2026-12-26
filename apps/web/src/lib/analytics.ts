import type { Locale } from "@/i18n/config";
import dictionary from "@/lib/analytics-events.json";
import type { ToolKey } from "@/lib/tools";

/**
 * Privacy-aware product analytics for the interactive tools.
 *
 * Events carry only an allow-list of enumerated or numeric fields — never answers, free text,
 * names, e-mails or anything typed by the visitor. No data leaves the browser today: events are
 * dispatched as a DOM `acs:analytics` CustomEvent so a consent-aware sink can be attached later
 * (`registerAnalyticsSink`) without touching the tools.
 */
export type ToolEventName = "tool_opened" | "tool_started" | "step_completed" | "tool_completed" | "export_requested";

/**
 * The funnel events of the commercial pages (docs/ANALYTICS.md). Each says only that a step happened: no answer, no
 * contact detail, no amount. They use the same anonymous, cookieless, consent-free pipeline as the tool events (the
 * site never measures the customer area, so there is no registration event: D-46), and are labelled `funnel:<name>`.
 */
export type FunnelEventName = keyof typeof dictionary.funnel_events;
export const FUNNEL_EVENTS = Object.keys(dictionary.funnel_events) as FunnelEventName[];
const allowedValues = (name: string): readonly string[] => (dictionary.funnel_events as Record<string, { values?: string[] }>)[name]?.values ?? [];

export type ExportFormat = "print" | "text" | "link" | "pdf";

export interface ToolEvent {
  name: ToolEventName | FunnelEventName;
  tool: ToolKey | "funnel";
  locale: Locale;
  /** 1-based step number (step_completed). */
  step?: number;
  totalSteps?: number;
  /** Enumerated result bucket (e.g. readiness level), never a raw answer. */
  result?: string;
  format?: ExportFormat;
}

type Sink = (event: ToolEvent) => void;

const sinks = new Set<Sink>();
const RESULT_PATTERN = /^[a-z_]{1,32}$/;
const FORMATS: ReadonlySet<string> = new Set(["print", "text", "link", "pdf"]);

/** Builds the event from allow-listed fields only; anything else is dropped. */
export function sanitizeToolEvent(input: ToolEvent & Record<string, unknown>): ToolEvent {
  const event: ToolEvent = { name: input.name, tool: input.tool, locale: input.locale };
  const int = (value: unknown) => (Number.isInteger(value) && (value as number) >= 0 && (value as number) < 100 ? (value as number) : undefined);
  const step = int(input.step);
  const totalSteps = int(input.totalSteps);
  if (step !== undefined) event.step = step;
  if (totalSteps !== undefined) event.totalSteps = totalSteps;
  if (typeof input.result === "string" && RESULT_PATTERN.test(input.result) && (input.tool !== "funnel" || allowedValues(input.name).includes(input.result))) event.result = input.result;
  if (typeof input.format === "string" && FORMATS.has(input.format)) event.format = input.format as ExportFormat;
  return event;
}

/** One funnel step. Only the names of the dictionary are accepted; an event that needs a category is dropped here. */
export function trackFunnelEvent(name: FunnelEventName, locale: Locale, step?: number): void {
  if (!FUNNEL_EVENTS.includes(name) || allowedValues(name).length > 0) return;
  trackToolEvent({ name, tool: "funnel", locale, ...(step !== undefined ? { step } : {}) });
}

/** A funnel event with one category from the closed list of the dictionary; any other value drops the event. */
export function trackFunnelChoice(name: FunnelEventName, locale: Locale, value: string): void {
  if (allowedValues(name).includes(value)) trackToolEvent({ name, tool: "funnel", locale, result: value });
}

/** The label the statistics store: `<tool>:<event>`, and for funnel events with a closed list also `=<value>`. */
export function eventLabel(event: ToolEvent): string {
  return `${event.tool}:${event.name}${event.tool === "funnel" && event.result ? `=${event.result}` : ""}`;
}

export function registerAnalyticsSink(sink: Sink): () => void {
  sinks.add(sink);
  return () => sinks.delete(sink);
}

export function trackToolEvent(event: ToolEvent): void {
  const clean = sanitizeToolEvent(event as ToolEvent & Record<string, unknown>);
  for (const sink of sinks) sink(clean);
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("acs:analytics", { detail: clean }));
}
