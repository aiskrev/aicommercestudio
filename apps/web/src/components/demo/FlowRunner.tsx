"use client";

import { type FormEvent, useEffect, useId, useLayoutEffect, useRef, useState } from "react";

import { AddToBrief } from "@/components/brief/AddToBrief";
import { MOTION_EVENT, motionPaused } from "@/components/motion/pause";
import { prefersReducedMotion } from "@/components/motion/reveal";
import { Icon, type IconName } from "@/components/ui/Icon";
import { Alert, Button, buttonClass, cx } from "@/components/ui/primitives";
import type { Locale } from "@/i18n/config";
import { demoFlowTexts } from "@/i18n/demo-flows";
import { demoTexts } from "@/i18n/demos";
import { demoFacts } from "@/lib/demo-brief";
import { DEMO_FLOW_KEYS, DEMO_NEEDS, type DemoFlowKey, type DemoNeed, FLOW_CASES, type FlowActor, type FlowCase, type FlowDecision, type FlowStageKey, isDemoFlowKey } from "@/lib/demo-flow-keys";

interface Stage {
  key: FlowStageKey;
  actor: FlowActor;
  status: string;
  code: string;
  items: string[];
}
interface Row {
  key: "request" | "detail" | "draft" | "status";
  before: string;
  after: string;
  by: "rule" | "model" | "person" | null;
}
interface FlowRun {
  flow: DemoFlowKey;
  case: FlowCase;
  state: "waiting" | "stopped" | "finished";
  attempt: number;
  attempts: number;
  allowed: FlowDecision[];
  stages: Stage[];
  record: Row[];
}

const STEP_MS = 1100;
const ACTOR_ICON: Record<FlowActor, IconName> = { system: "inbox", rule: "check", model: "sparkles", person: "users" };
const DOT: Record<string, string> = { done: "done", simulated: "done", flagged: "waiting", waiting: "waiting", refused: "waiting", stopped: "waiting" };
const TONE: Record<string, string> = { done: "badge-success", simulated: "badge-accent", flagged: "badge-warning", waiting: "badge-warning", refused: "badge-warning", stopped: "badge-warning" };

const fill = (template: string, values: Record<string, string | number>) => template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key]));
const still = () => prefersReducedMotion() || motionPaused();

/** How many steps have something to show; the rest wait for a decision. */
const reached = (run: FlowRun) => {
  const next = run.stages.findIndex((stage) => stage.status === "not_reached");
  return next === -1 || run.state === "stopped" ? run.stages.length : next;
};

/**
 * One process with branches (docs/AI_DEMONSTRATIONS.md). The server answers with the whole state for the decisions so
 * far; the steps are then shown one after another. With reduced motion or the site's pause button nothing moves on its
 * own: the visitor opens every step. Nothing is requested before "start", so a reload never begins anything.
 */
export function FlowRunner({ locale, links }: { locale: Locale; links: Record<DemoFlowKey, { service: string; contact: string }> }) {
  const t = demoFlowTexts[locale];
  const errors = demoTexts[locale].errors;
  const id = useId();
  const [flow, setFlow] = useState<DemoFlowKey>(DEMO_FLOW_KEYS[0]);
  const [variant, setVariant] = useState<FlowCase>("normal");
  const [run, setRun] = useState<FlowRun | null>(null);
  const [decisions, setDecisions] = useState<FlowDecision[]>([]);
  const [shown, setShown] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [need, setNeed] = useState<DemoNeed | null>(null);
  // The answer to an earlier choice must not replace the current one.
  const request = useRef(0);
  const waiting = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const outcome = useRef<HTMLDivElement>(null);

  // A link from the demo centre names the process in the hash; it is only selected, never started.
  useEffect(() => {
    const wanted = window.location.hash.slice(1);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (isDemoFlowKey(wanted)) setFlow(wanted);
  }, []);

  const last = run ? reached(run) : 0;
  const complete = Boolean(run) && shown >= last;

  useEffect(() => {
    if (!playing || !run || complete) return;
    const timer = window.setTimeout(() => setShown((count) => count + 1), STEP_MS);
    return () => window.clearTimeout(timer);
  }, [playing, run, complete, shown]);

  // A new result is announced by its heading. In the same step as the result: a later focus could take the keyboard away.
  useLayoutEffect(() => {
    if (run) heading.current?.focus();
  }, [run]);

  // The step buttons disappear after the last step: a keyboard user continues at the decision, not at the top.
  useEffect(() => {
    if (complete && document.activeElement === document.body) outcome.current?.focus({ preventScroll: true });
  }, [complete]);

  useEffect(() => {
    const stop = () => {
      if (motionPaused()) setPlaying(false);
    };
    window.addEventListener(MOTION_EVENT, stop);
    return () => window.removeEventListener(MOTION_EVENT, stop);
  }, []);

  function clear() {
    request.current += 1;
    setRun(null);
    setDecisions([]);
    setShown(0);
    setPlaying(false);
    waiting.current = false;
    setBusy(false);
    setError(null);
  }

  async function ask(path: FlowDecision[]) {
    if (waiting.current) return;
    waiting.current = true;
    const ticket = ++request.current;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/public/demos/flows/${flow}/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept-Language": locale },
        body: JSON.stringify({ case: variant, decisions: path }),
        cache: "no-store",
      });
      if (ticket !== request.current) return;
      if (!response.ok) return setError(response.status === 429 ? errors.rateLimited : response.status === 422 || response.status === 404 ? errors.invalid : errors.failed);
      const next = (await response.json()) as FlowRun;
      if (ticket !== request.current) return;
      // Everything up to the step that was just decided is already known to the visitor.
      const from = run && path.length > 0 ? next.stages.findIndex((stage, index) => stage.status !== run.stages[index].status || stage.code !== run.stages[index].code) : 0;
      setRun(next);
      setDecisions(path);
      setShown(Math.max(1, Math.min(from + 1, reached(next))));
      setPlaying(!still());
    } catch {
      if (ticket === request.current) setError(errors.failed);
    } finally {
      if (ticket === request.current) {
        waiting.current = false;
        setBusy(false);
      }
    }
  }

  function start(event: FormEvent) {
    event.preventDefault();
    void ask([]);
  }

  const code = (value: string) => t.codes[value] ?? value.replaceAll("_", " ");
  const current = run && shown > 0 ? run.stages[shown - 1] : null;

  return (
    <div className="grid gap-10" data-testid="flow-runner" data-flow={flow} data-case={variant}>
      <form method="post" onSubmit={start} className="card grid gap-6 p-5 sm:p-6" aria-describedby={`${id}-badge`}>
        <p id={`${id}-badge`} className="flex flex-wrap items-center gap-2 text-body-sm">
          <span className="badge badge-warning" data-testid="flow-badge">
            {t.badge}
          </span>
          <span className="text-fg-muted">{t.badgeLong}</span>
        </p>
        <Choices
          anchors
          legend={t.processLabel}
          name={`${id}-flow`}
          value={flow}
          options={DEMO_FLOW_KEYS.map((key) => ({ key, title: t.flows[key].title, text: t.flows[key].lead }))}
          onChange={(key) => {
            clear();
            setFlow(key);
          }}
        />
        <Choices
          legend={t.caseLabel}
          name={`${id}-case`}
          value={variant}
          options={FLOW_CASES.map((key) => ({ key, ...t.cases[key] }))}
          onChange={(key) => {
            clear();
            setVariant(key);
          }}
        />
        <div>
          <Button type="submit" loading={busy && !run} loadingLabel={t.starting} data-testid="flow-start">
            {run ? t.again : t.start}
          </Button>
        </div>
        {error && (
          <Alert tone="error" role="alert">
            {error}
          </Alert>
        )}
      </form>

      <section aria-labelledby={`${id}-actors`}>
        <h2 id={`${id}-actors`} className="t-h3">
          {t.actorsTitle}
        </h2>
        <dl className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="flow-actors">
          {(Object.keys(ACTOR_ICON) as FlowActor[]).map((actor) => (
            <div key={actor} className="min-w-0">
              <dt className="flex items-center gap-2 font-medium">
                <Icon name={ACTOR_ICON[actor]} className="h-4 w-4 text-brand" />
                {t.actors[actor].name}
              </dt>
              <dd className="mt-1 text-body-sm text-fg-muted">{t.actors[actor].text}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby={`${id}-steps`} className="grid gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id={`${id}-steps`} ref={heading} tabIndex={-1} className="t-h2 outline-none">
            {t.stepsTitle}
          </h2>
          {run && (
            <p className="text-body-sm text-fg-muted" data-testid="flow-attempt">
              {fill(t.attempt, { n: run.attempt, total: run.attempts })}
            </p>
          )}
        </div>
        {!run && (
          <p className="text-fg-muted" data-testid="flow-empty">
            {t.empty}
          </p>
        )}
        {/* One short sentence per step for screen readers; the list itself is not a live region. */}
        <p role="status" className="sr-only">
          {run && current ? fill(t.progress, { n: shown, total: run.stages.length, title: t.stages[current.key], status: t.statuses[current.status] }) : ""}
        </p>
        {run && (
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:items-start">
            <div className="min-w-0">
              <ol data-testid="flow-steps" data-shown={shown}>
                {run.stages.map((stage, index) => {
                  const visible = index < shown;
                  const status = visible ? stage.status : "pending";
                  return (
                    <li key={stage.key} className="fc-run-step" data-state={visible ? (DOT[stage.status] ?? "pending") : "pending"} data-step={stage.key} data-status={status}>
                      <span className="fc-run-dot" aria-hidden="true">
                        <Icon name={ACTOR_ICON[stage.actor]} className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <h3 className="flex flex-wrap items-center gap-2 font-medium">
                          {t.stages[stage.key]}
                          <span className="badge" data-actor={stage.actor}>
                            {t.actors[stage.actor].name}
                          </span>
                          <span className={cx("badge", TONE[status])}>{t.statuses[status]}</span>
                        </h3>
                        {visible && (
                          <>
                            <p className="mt-1 text-body-sm text-fg-secondary">{code(stage.code)}</p>
                            {stage.items.length > 0 && (
                              <ul className="mt-2 grid list-disc gap-1 pl-5 text-body-sm text-fg-muted">
                                {stage.items.map((item) => (
                                  <li key={item}>{code(item)}</li>
                                ))}
                              </ul>
                            )}
                          </>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
              {!complete && (
                <div className="mt-2 flex flex-wrap gap-3" data-testid="flow-controls">
                  <Button type="button" variant="secondary" size="sm" onClick={() => setPlaying((on) => !on)} data-testid="flow-play">
                    {playing ? t.pause : t.play}
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setPlaying(false);
                      setShown((count) => Math.min(count + 1, last));
                    }}
                    data-testid="flow-next"
                  >
                    {t.next}
                  </Button>
                </div>
              )}
              {complete && (
                <div ref={outcome} tabIndex={-1} className="mt-2 grid gap-4 outline-none" data-testid="flow-decision" data-state={run.state}>
                  {run.allowed.length > 0 && (
                    <div role="group" aria-label={t.decide} className="flex flex-wrap items-center gap-3">
                      <span className="t-label">{t.decide}:</span>
                      {run.allowed.map((decision) => (
                        <Button key={decision} type="button" size="sm" variant={decision === "refuse" ? "secondary" : "primary"} disabled={busy} onClick={() => void ask([...decisions, decision])} data-testid={`flow-${decision}`}>
                          {t.decisions[decision]}
                        </Button>
                      ))}
                    </div>
                  )}
                  {run.state === "stopped" && run.allowed.length === 0 && <Alert tone="warning">{t.noMoreAttempts}</Alert>}
                  {run.state === "finished" && <Alert tone="info">{t.finished}</Alert>}
                </div>
              )}
            </div>
            <RecordPanel run={run} complete={complete} shown={shown} text={t} code={code} />
          </div>
        )}
      </section>

      {run && (
        <section aria-labelledby={`${id}-mine`} className="card grid gap-5 p-5 sm:p-6" data-testid="flow-mine">
          <div>
            <h2 id={`${id}-mine`} className="t-h3-lg">
              {t.mine.title}
            </h2>
            <p className="mt-2 max-w-3xl text-body-sm text-fg-muted">{t.mine.lead}</p>
          </div>
          <Choices legend={t.mine.need} name={`${id}-need`} value={need} options={DEMO_NEEDS.map((key) => ({ key, title: t.mine.needs[key] }))} onChange={setNeed} />
          <AddToBrief locale={locale} tool="demo" facts={demoFacts(run.flow, need)} label={t.mine.add} />
          <p className="flex flex-wrap gap-3">
            <a className={buttonClass("primary")} href={links[run.flow].contact} data-testid="flow-contact">
              {t.mine.contact}
            </a>
            <a className={buttonClass("secondary")} href={links[run.flow].service} data-testid="flow-service">
              {t.mine.service}
            </a>
          </p>
        </section>
      )}
    </div>
  );
}

/** `anchors`: every choice can be the target of a link (/protsesi#order_stock), so the page opens at it. */
function Choices<Key extends string>({ legend, name, value, options, onChange, anchors = false }: { legend: string; name: string; value: Key | null; options: { key: Key; title: string; text?: string }[]; onChange: (key: Key) => void; anchors?: boolean }) {
  return (
    <fieldset className="min-w-0">
      <legend className="t-label">{legend}</legend>
      <div className="mt-2 grid gap-2 md:grid-cols-3">
        {options.map((option) => (
          <label key={option.key} id={anchors ? option.key : undefined} className={anchors ? "fc-choice scroll-mt-32" : "fc-choice"}>
            <input type="radio" name={name} value={option.key} checked={value === option.key} onChange={() => onChange(option.key)} data-testid={`choose-${option.key}`} />
            <span className="h-full">
              <span className="fc-choice-mark" aria-hidden="true" />
              <span className="min-w-0">
                <span className="block font-medium">{option.title}</span>
                {option.text && <span className="mt-1 block text-body-sm text-fg-muted">{option.text}</span>}
              </span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** Which step must have been shown before a line of the record may show its new value. */
const CHANGED_AT: Record<Row["key"], FlowStageKey | null> = { request: null, detail: "clarify", draft: "model", status: null };

function RecordPanel({ run, complete, shown, text, code }: { run: FlowRun; complete: boolean; shown: number; text: (typeof demoFlowTexts)[Locale]; code: (value: string) => string }) {
  const position = (key: FlowStageKey) => run.stages.findIndex((stage) => stage.key === key);
  return (
    <section aria-label={text.record.title} className="card min-w-0 p-5" data-testid="flow-record">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="t-h3">{text.record.title}</h3>
        <span className="badge badge-warning">{text.badge}</span>
      </div>
      <p className="mt-2 text-body-sm text-fg-muted">{text.record.lead}</p>
      <dl className="mt-4 grid gap-4">
        {run.record.map((row) => {
          const step = CHANGED_AT[row.key];
          const open = complete || (step !== null && shown > position(step));
          const changed = open && row.by !== null;
          return (
            <div key={row.key} className="border-t border-line-subtle pt-3" data-row={row.key} data-changed={changed}>
              <dt className="font-medium">{row.key === "detail" ? text.flows[run.flow].detail : text.record.rows[row.key]}</dt>
              <dd className="mt-1 text-body-sm">
                <span className="text-fg-muted">{text.record.before}:</span> {code(row.before)}
              </dd>
              <dd className="mt-1 text-body-sm">
                <span className="text-fg-muted">{text.record.after}:</span>{" "}
                {changed ? (
                  <>
                    <strong className="font-medium">{code(row.after)}</strong>{" "}
                    <span className="text-fg-muted">
                      ({text.record.changedBy}: {text.actors[row.by!].name})
                    </span>
                  </>
                ) : (
                  text.record.unchanged
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}
