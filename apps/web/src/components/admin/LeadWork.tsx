"use client";

import { type FormEvent, useCallback, useEffect, useId, useState } from "react";

import { useAdminI18n } from "@/components/admin/AdminI18n";
import { useCrmFeatures } from "@/components/admin/CrmFeaturesContext";
import { ErrorState, LoadingState, Panel } from "@/components/admin/ui";
import { Alert, Button, buttonClass, cx } from "@/components/ui/primitives";
import { fmt } from "@/i18n/admin";
import { todayTexts } from "@/i18n/admin/today";
import { adminFetch, ApiError } from "@/lib/admin-api";
import { type Channel, CHANNELS, duration, type LeadWorkState, localInput, plainDate, type QuestionDraft, type Side, workingTime } from "@/lib/crm-today";
import { formatDateTime } from "@/lib/format";

type FormKind = "reply" | "client_reply" | "correction";

/**
 * Who replied to whom on an enquiry and whose turn it is. Staff write down what they did by themselves; the panel sends
 * nothing. Not drawn while the day screen is switched off.
 */
export function LeadWork({ leadId, onChanged }: { leadId: string; onChanged?: () => void }) {
  const { today } = useCrmFeatures();
  return today ? <WorkPanel leadId={leadId} onChanged={onChanged} /> : null;
}

function WorkPanel({ leadId, onChanged }: { leadId: string; onChanged?: () => void }) {
  const { t: dict, locale } = useAdminI18n();
  const t = todayTexts[locale].work;
  const base = `/api/admin/leads/${leadId}`;
  const [work, setWork] = useState<LeadWorkState | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [failure, setFailure] = useState<{ attempt: number; error: unknown } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(() => adminFetch<LeadWorkState>(`${base}/work`), [base]);
  useEffect(() => {
    let active = true;
    load().then(
      (data) => active && setWork(data),
      // 404: the day screen is switched off on the server, so there is nothing to show and nothing to repair.
      (error: unknown) => active && setFailure(error instanceof ApiError && error.status === 404 ? null : { attempt, error }),
    );
    return () => {
      active = false;
    };
  }, [load, attempt]);

  /** Every write names the entry the editor saw last; on a conflict the newer state is shown and nothing is lost. */
  async function record(body: object, done: string = t.saved): Promise<boolean> {
    if (!work) return false;
    setBusy(true);
    setMessage(null);
    try {
      setWork(await adminFetch<LeadWorkState>(`${base}/work`, { method: "POST", body: JSON.stringify({ expected_version: work.version, ...body }) }));
      setMessage({ ok: true, text: done });
      onChanged?.();
      return true;
    } catch (error) {
      const code = error instanceof ApiError ? error.code : "";
      setMessage({ ok: false, text: t.errors[code] ?? t.failed });
      if (code === "work_stale" || code === "undo_not_possible") await load().then(setWork, () => undefined);
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (!work) {
    if (!failure) return null;
    const { error } = failure;
    return (
      <Panel title={t.title}>
        {failure.attempt === attempt ? (
          <ErrorState
            message={error instanceof ApiError ? error.message : dict.common.unexpected}
            requestId={error instanceof ApiError ? error.requestId : null}
            onRetry={() => setAttempt((value) => value + 1)}
          />
        ) : (
          <LoadingState rows={2} />
        )}
      </Panel>
    );
  }
  const first = work.first_reply;
  const spent = { working: workingTime(first.working_minutes ?? 0, locale), elapsed: duration(first.elapsed_minutes ?? 0, locale) };
  return (
    <Panel title={t.title}>
      <div className="grid gap-6 text-sm" data-testid="lead-work" data-waiting={work.waiting_on ?? "none"}>
        <div className="grid gap-2">
          <p className="text-slate-400">{t.lead}</p>
          <p className="text-base font-semibold" data-testid="work-turn">
            {work.open ? t.state[work.waiting_on ?? "none"] : t.state.closed}
          </p>
          {work.correction && (
            <p className="break-words text-amber-200">
              {work.correction.until
                ? fmt(t.byHandUntil, { until: plainDate(work.correction.until, locale), reason: work.correction.reason })
                : fmt(t.byHand, { reason: work.correction.reason })}
            </p>
          )}
          <p data-testid="work-first-reply">
            <span className="text-slate-400">{t.first}: </span>
            {first.state === "replied" && first.at
              ? fmt(t.firstAt, { at: formatDateTime(first.at, locale), channel: t.channels[first.channel ?? "other"], ...spent })
              : first.state === "waiting"
                ? fmt(t.firstWaiting, spent)
                : t.firstUnknown}
          </p>
          <p className="text-xs text-slate-400">{t.automatic}</p>
        </div>
        <EntryForm busy={busy} onRecord={record} />
        {message && (
          <Alert tone={message.ok ? "success" : "error"} role={message.ok ? "status" : "alert"}>
            {message.text}
          </Alert>
        )}
        <Question base={base} busy={busy} onApprove={(text) => record({ kind: "question", text }, t.question.approved)} />
        <History work={work} busy={busy} onUndo={(number, text) => record({ kind: "undo", undoes: number, text })} />
      </div>
    </Panel>
  );
}

function EntryForm({ busy, onRecord }: { busy: boolean; onRecord: (body: object) => Promise<boolean> }) {
  const { locale } = useAdminI18n();
  const t = todayTexts[locale].work;
  const id = useId();
  const [kind, setKind] = useState<FormKind>("reply");
  const [channel, setChannel] = useState<Channel>("email");
  const [at, setAt] = useState(() => localInput(new Date()));
  const [side, setSide] = useState<Side>("client");
  const [until, setUntil] = useState("");
  const [text, setText] = useState("");
  const correction = kind === "correction";

  async function submit(event: FormEvent) {
    event.preventDefault();
    const body = correction
      ? { kind, waiting_on: side, until: until || null, text: text.trim() }
      : { kind, channel, occurred_at: new Date(at).toISOString(), text: text.trim() };
    if (await onRecord(body)) {
      setText("");
      setUntil("");
      setAt(localInput(new Date()));
    }
  }

  return (
    <form method="post" onSubmit={submit} data-testid="work-form">
      <fieldset className="grid gap-3 rounded-lg border border-white/[0.08] p-4">
        <legend className="px-1 font-semibold">{t.form.legend}</legend>
        <label className="grid gap-1.5">
          <span>{t.form.kind}</span>
          <select className="field" value={kind} onChange={(event) => setKind(event.target.value as FormKind)}>
            {(["reply", "client_reply", "correction"] as const).map((value) => (
              <option key={value} value={value}>
                {t.form.kinds[value]}
              </option>
            ))}
          </select>
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          {correction ? (
            <>
              <label className="grid gap-1.5">
                <span>{t.form.waitingOn}</span>
                <select className="field" value={side} onChange={(event) => setSide(event.target.value as Side)}>
                  <option value="client">{t.form.sides.client}</option>
                  <option value="team">{t.form.sides.team}</option>
                </select>
              </label>
              <div className="grid gap-1.5">
                <label htmlFor={`${id}-until`}>{t.form.until}</label>
                <input id={`${id}-until`} type="date" className="field" value={until} aria-describedby={`${id}-until-hint`} onChange={(event) => setUntil(event.target.value)} />
                <span id={`${id}-until-hint`} className="text-xs text-slate-400">
                  {t.form.untilHint}
                </span>
              </div>
            </>
          ) : (
            <>
              <label className="grid gap-1.5">
                <span>{t.form.channel}</span>
                <select className="field" value={channel} onChange={(event) => setChannel(event.target.value as Channel)}>
                  {CHANNELS.map((value) => (
                    <option key={value} value={value}>
                      {t.channels[value]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="grid gap-1.5">
                <span>{t.form.occurredAt}</span>
                <input type="datetime-local" className="field" required value={at} onChange={(event) => setAt(event.target.value)} />
              </label>
            </>
          )}
        </div>
        <div className="grid gap-1.5">
          <label htmlFor={`${id}-text`}>{correction ? t.form.reason : t.form.note}</label>
          <input id={`${id}-text`} className="field" maxLength={500} required={correction} minLength={correction ? 3 : undefined} value={text} aria-describedby={`${id}-hint`} onChange={(event) => setText(event.target.value)} />
          <span id={`${id}-hint`} className="text-xs text-slate-400">
            {t.form.hint}
          </span>
        </div>
        <div>
          <Button type="submit" size="sm" disabled={busy}>
            {t.form.save}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}

function Question({ base, busy, onApprove }: { base: string; busy: boolean; onApprove: (text: string) => Promise<boolean> }) {
  const { locale } = useAdminI18n();
  const all = todayTexts[locale].work;
  const t = all.question;
  const id = useId();
  const [draft, setDraft] = useState<QuestionDraft | null>(null);
  const [text, setText] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function prepare() {
    setMessage(null);
    try {
      const next = await adminFetch<QuestionDraft>(`${base}/next-question`);
      setDraft(next);
      setText(next.text);
    } catch {
      setMessage({ ok: false, text: all.failed });
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setMessage({ ok: true, text: t.copied });
    } catch {
      setMessage({ ok: false, text: t.copyFailed });
    }
  }

  return (
    <section aria-label={t.title} className="grid gap-3" data-testid="work-question">
      <h3 className="font-semibold">{t.title}</h3>
      <p className="text-slate-400">{t.lead}</p>
      {!draft && (
        <div>
          <button type="button" className={buttonClass("secondary", "sm")} onClick={() => void prepare()}>
            {t.prepare}
          </button>
        </div>
      )}
      {draft && draft.questions.length === 0 && <p>{t.none}</p>}
      {draft && draft.questions.length > 0 && (
        <>
          <label className="grid gap-1.5" htmlFor={`${id}-text`}>
            <span>{fmt(t.text, { language: t.languages[draft.locale] })}</span>
          </label>
          <textarea id={`${id}-text`} lang={draft.locale} className="field min-h-32" maxLength={2000} value={text} onChange={(event) => setText(event.target.value)} />
          <div className="flex flex-wrap gap-2">
            <button type="button" className={buttonClass("secondary", "sm")} onClick={() => void copy()}>
              {t.copy}
            </button>
            <button type="button" className={buttonClass("secondary", "sm")} disabled={busy || text.trim().length < 3} onClick={() => void onApprove(text.trim())}>
              {t.approve}
            </button>
          </div>
        </>
      )}
      {message && (
        <p role="status" className={message.ok ? "text-emerald-300" : "text-rose-300"}>
          {message.text}
        </p>
      )}
    </section>
  );
}

function History({ work, busy, onUndo }: { work: LeadWorkState; busy: boolean; onUndo: (number: number, text: string) => Promise<boolean> }) {
  const { locale } = useAdminI18n();
  const t = todayTexts[locale].work;
  const id = useId();
  const [undoing, setUndoing] = useState<number | null>(null);
  const [reason, setReason] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (undoing !== null && (await onUndo(undoing, reason.trim()))) {
      setUndoing(null);
      setReason("");
    }
  }

  return (
    <section aria-label={t.history} className="grid gap-3">
      <h3 className="font-semibold">{t.history}</h3>
      {work.events.length === 0 ? (
        <p className="text-slate-400">{t.historyEmpty}</p>
      ) : (
        <ol className="grid gap-3" data-testid="work-history">
          {work.events.map((event) => {
            const detail = [
              event.channel && t.channels[event.channel],
              event.occurred_at && formatDateTime(event.occurred_at, locale),
              event.waiting_on && t.form.sides[event.waiting_on],
              event.until && plainDate(event.until, locale),
            ].filter(Boolean);
            return (
              <li key={event.number} className="grid gap-1 border-b border-white/[0.06] pb-3" data-entry={event.number} data-undone={event.undone}>
                <p className={cx("break-words", event.undone && "text-slate-400 line-through")}>
                  {event.number}. {fmt(t.kinds[event.kind], { number: event.undoes ?? "" })}
                  {detail.length > 0 && ` (${detail.join(", ")})`}
                  {event.text && `: ${event.text}`}
                </p>
                <p className="text-xs text-slate-400">
                  {event.actor ?? "—"} · {formatDateTime(event.created_at, locale)}
                  {event.undone && ` · ${t.undone}`}
                </p>
                {!event.undone && event.kind !== "undo" && undoing !== event.number && (
                  <div>
                    <button type="button" className="text-cyan-300 underline" aria-label={`${t.undo} ${event.number}`} disabled={busy} onClick={() => setUndoing(event.number)}>
                      {t.undo}
                    </button>
                  </div>
                )}
                {undoing === event.number && (
                  <form method="post" onSubmit={submit} className="flex flex-wrap items-end gap-2">
                    <div className="grid min-w-0 flex-1 gap-1.5">
                      <label htmlFor={`${id}-undo`}>{t.undoReason}</label>
                      <input id={`${id}-undo`} className="field" required minLength={3} maxLength={500} value={reason} onChange={(change) => setReason(change.target.value)} />
                    </div>
                    <Button type="submit" size="sm" disabled={busy}>
                      {t.undoConfirm}
                    </Button>
                    <button type="button" className={buttonClass("secondary", "sm")} onClick={() => setUndoing(null)}>
                      {t.cancel}
                    </button>
                  </form>
                )}
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
