/**
 * The staff form of a monthly report as plain strings, and its two-way conversion to what the API takes. Lists are
 * typed one entry per line with "|" between the fields. A list that is not confirmed as complete is sent as `null`,
 * which the report shows as "not measured"; a confirmed empty list means "none".
 */
export type Coverage = { source: string; from_day: number; to_day: number };
export type ReportInputs = {
  incident_monitoring: Coverage | null;
  run_monitoring: Coverage | null;
  availability: { source: string; observed_minutes: number; down_minutes: number; checked_at: string } | null;
  tasks: { ref: string; title: string; done_on: string }[] | null;
  checks: { ref: string; title: string; passed: boolean; checked_on: string }[] | null;
  support_costs: { ref: string; title: string; amount: string; currency: string }[] | null;
  human_review: { source: string; reviewed: number; rejected: number } | null;
  next_actions: string[];
  limitations: string[];
};
type CoverageForm = { source: string; from: string; to: string };
type ListForm = { complete: boolean; text: string };
export type ReportForm = {
  incidents: CoverageForm;
  runs: CoverageForm;
  availability: { source: string; observed: string; down: string; checked: string };
  review: { source: string; reviewed: string; rejected: string };
  tasks: ListForm;
  checks: ListForm;
  costs: ListForm;
  next: string;
  limits: string;
};
export type FormProblem = { field: keyof ReportForm; line: number | null };

const coverageForm = (value: Coverage | null): CoverageForm => ({ source: value?.source ?? "", from: value ? String(value.from_day) : "1", to: value ? String(value.to_day) : "" });
const listForm = <T>(items: T[] | null, line: (item: T) => string): ListForm => ({ complete: items !== null, text: (items ?? []).map(line).join("\n") });

export function toForm(inputs: ReportInputs): ReportForm {
  const { availability, human_review: review } = inputs;
  return {
    incidents: coverageForm(inputs.incident_monitoring),
    runs: coverageForm(inputs.run_monitoring),
    availability: {
      source: availability?.source ?? "",
      observed: availability ? String(availability.observed_minutes) : "",
      down: availability ? String(availability.down_minutes) : "",
      checked: availability ? availability.checked_at.slice(0, 10) : "",
    },
    review: { source: review?.source ?? "", reviewed: review ? String(review.reviewed) : "", rejected: review ? String(review.rejected) : "" },
    tasks: listForm(inputs.tasks, (item) => [item.ref, item.title, item.done_on].join(" | ")),
    checks: listForm(inputs.checks, (item) => [item.ref, item.title, item.passed ? "+" : "-", item.checked_on].join(" | ")),
    costs: listForm(inputs.support_costs, (item) => [item.ref, item.title, item.amount, item.currency].join(" | ")),
    next: inputs.next_actions.join("\n"),
    limits: inputs.limitations.join("\n"),
  };
}

const lines = (text: string) => text.split("\n").map((line) => line.trim()).filter(Boolean);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const whole = (value: string): number | null => (/^\d{1,9}$/.test(value.trim()) ? Number(value) : null);

/** Either the inputs, or everything that could not be read, by field and line. The server checks the values again. */
export function fromForm(form: ReportForm): { inputs: ReportInputs; problems: null } | { inputs: null; problems: FormProblem[] } {
  const problems: FormProblem[] = [];
  const bad = (field: keyof ReportForm, line: number | null = null) => {
    problems.push({ field, line });
    return null;
  };
  // An empty source means "nobody watched". Numbers without a source are refused instead of being dropped silently.
  function coverage(field: "incidents" | "runs"): Coverage | null {
    const { source, from, to } = form[field];
    if (!source.trim()) return to.trim() ? bad(field) : null;
    const [from_day, to_day] = [whole(from), whole(to)];
    return from_day === null || to_day === null ? bad(field) : { source: source.trim(), from_day, to_day };
  }
  function list<T>(field: "tasks" | "checks" | "costs", read: (cells: string[]) => T | null): T[] | null {
    const { complete, text } = form[field];
    const rows = lines(text);
    if (!complete) return rows.length ? bad(field) : null;
    return rows.map((row, index) => read(row.split("|").map((cell) => cell.trim())) ?? bad(field, index + 1)).filter((item): item is NonNullable<typeof item> => item !== null) as T[];
  }
  function availability(): ReportInputs["availability"] {
    const { source, observed, down, checked } = form.availability;
    if (!source.trim()) return observed.trim() || down.trim() ? bad("availability") : null;
    const [observed_minutes, down_minutes] = [whole(observed), whole(down)];
    if (observed_minutes === null || down_minutes === null || !DATE.test(checked)) return bad("availability");
    return { source: source.trim(), observed_minutes, down_minutes, checked_at: `${checked}T12:00:00Z` };
  }
  function review(): ReportInputs["human_review"] {
    const { source, reviewed: seen, rejected: refused } = form.review;
    if (!source.trim()) return seen.trim() || refused.trim() ? bad("review") : null;
    const [reviewed, rejected] = [whole(seen), whole(refused)];
    return reviewed === null || rejected === null ? bad("review") : { source: source.trim(), reviewed, rejected };
  }
  const inputs: ReportInputs = {
    incident_monitoring: coverage("incidents"),
    run_monitoring: coverage("runs"),
    availability: availability(),
    tasks: list("tasks", ([ref, title, done_on, ...rest]) => (ref && title && DATE.test(done_on ?? "") && !rest.length ? { ref, title, done_on } : null)),
    checks: list("checks", ([ref, title, passed, checked_on, ...rest]) =>
      ref && title && (passed === "+" || passed === "-") && DATE.test(checked_on ?? "") && !rest.length ? { ref, title, passed: passed === "+", checked_on } : null,
    ),
    support_costs: list("costs", ([ref, title, amount, currency, ...rest]) => {
      const sum = (amount ?? "").replace(",", ".");
      return ref && title && /^\d{1,7}(\.\d{1,2})?$/.test(sum) && /^[A-Z]{3}$/.test(currency ?? "") && !rest.length ? { ref, title, amount: sum, currency } : null;
    }),
    human_review: review(),
    next_actions: lines(form.next),
    limitations: lines(form.limits),
  };
  return problems.length ? { inputs: null, problems } : { inputs, problems: null };
}

/** The month before `now`, the one a report is usually prepared for. */
export function previousMonth(now: Date): string {
  const first = new Date(Date.UTC(now.getFullYear(), now.getMonth() - 1, 1));
  return first.toISOString().slice(0, 7);
}
