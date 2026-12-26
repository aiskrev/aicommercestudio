"use client";

import { type FormEvent, useState } from "react";

import { Block } from "@/components/account/Block";
import { Alert, Button } from "@/components/ui/primitives";
import type { Locale } from "@/i18n/config";
import { type DeliveryTexts, deliveryTexts, fillText } from "@/i18n/project-delivery";
import { AccountError, projectsFetch } from "@/lib/account-api";
import { accessLost } from "@/lib/use-fresh-data";

type OverviewTexts = DeliveryTexts["overview"];
export type Overview = {
  expected_from_you: { kind: keyof OverviewTexts["expectedItems"]; title: string | null; version: number | null; detail: string | null; can_act: boolean }[];
  we_are_doing: { kind: "prepare_scope" | "prepare_start" | "stage" | "work" | "answer_request" | "maintenance"; title: string | null; timing: string | null }[];
  last_confirmed: { kind: keyof OverviewTexts["confirmedItems"]; title: string | null; version: number | null; at: string; by: "client" | "team" } | null;
  next_result: { title: string; indicative_timing: string | null; in_progress: boolean } | null;
  dependencies: { who: "offer" | "client" | "third_party"; text: string; stage: string | null }[];
  documents: { total: number; waiting_decision: number; changed_since_review: number } | null;
};
type ResultState = keyof DeliveryTexts["results"]["states"];
export type Result = {
  criterion: number;
  text: string;
  state: ResultState;
  links: { kind: "document" | "stage"; id: string; title: string | null; version: number | null; state: ResultState; at: string | null }[];
};
export type Change = {
  id: string;
  number: number;
  title: string;
  reason: string | null;
  scope_impact: string;
  price_kind: keyof DeliveryTexts["changes"]["prices"];
  price_amount: string | null;
  currency: string;
  time_kind: keyof DeliveryTexts["changes"]["times"];
  time_days: number | null;
  state: keyof DeliveryTexts["changes"]["states"];
  revision: number;
  base_scope_version: number | null;
  decided_at: string | null;
  decided_by: "you" | "member" | null;
  decision_note: string | null;
  can_decide: boolean;
};
export type Handover = {
  published_at: string;
  updated_at: string;
  items: {
    key: keyof DeliveryTexts["handover"]["keys"];
    state: keyof DeliveryTexts["handover"]["states"];
    holder: keyof DeliveryTexts["handover"]["holders"];
    note: string | null;
    document: { id: string; title: string } | null;
  }[];
};

const day = (value: string, locale: Locale) => new Date(value).toLocaleDateString(locale === "bg" ? "bg-BG" : "en-GB");
const money = (amount: string, currency: string, locale: Locale) =>
  new Intl.NumberFormat(locale === "bg" ? "bg-BG" : "en-IE", { style: "currency", currency }).format(Number(amount));

/** Where on the page the person can act on an item; a stage waits for something that is not a button here. */
const ANCHOR: Partial<Record<Overview["expected_from_you"][number]["kind"], string>> = {
  approve_scope: "#p-actions",
  review_result: "#p-actions",
  decide_document: "#p-documents",
  decide_change: "#p-changes",
};

export function ProjectOverview({ locale, overview }: { locale: Locale; overview: Overview }) {
  const t = deliveryTexts[locale].overview;
  const { last_confirmed: confirmed, next_result: next, documents } = overview;
  return (
    <Block id="overview" title={t.title}>
      <div className="grid gap-4 md:grid-cols-2">
        <section className="card grid content-start gap-2 p-4" aria-labelledby="p-expected" data-testid="project-expected">
          <h4 id="p-expected" className="font-semibold">{t.expected}</h4>
          {overview.expected_from_you.length === 0 ? (
            <p className="text-fg-muted">{t.expectedNone}</p>
          ) : (
            <ul className="grid gap-3">
              {overview.expected_from_you.map((item, index) => (
                <li key={`${item.kind}-${item.title}-${index}`} data-kind={item.kind} className="grid gap-1">
                  <span>{fillText(t.expectedItems[item.kind], item)}</span>
                  {item.detail && <span className="text-body-sm text-fg-secondary">{item.detail}</span>}
                  {!item.can_act && <span className="text-body-sm text-fg-muted">{t.ownersOnly}</span>}
                  {item.can_act && ANCHOR[item.kind] && (
                    <a href={ANCHOR[item.kind]} className="text-body-sm underline">{t.goTo}</a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card grid content-start gap-2 p-4" aria-labelledby="p-doing" data-testid="project-doing">
          <h4 id="p-doing" className="font-semibold">{t.doing}</h4>
          {overview.we_are_doing.length === 0 ? (
            <p className="text-fg-muted">{t.doingNone}</p>
          ) : (
            <ul className="grid gap-3">
              {overview.we_are_doing.map((item, index) => (
                <li key={`${item.kind}-${item.title}-${index}`} data-kind={item.kind} className="grid gap-1">
                  <span>
                    {item.kind === "answer_request"
                      ? t.doingItems[item.title === "change_request" ? "change_request" : "support"]
                      : fillText(t.doingItems[item.kind], item)}
                  </span>
                  {item.timing && <span className="text-body-sm text-fg-muted">{t.timing}: {item.timing}</span>}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <dl className="mt-2 grid gap-4 md:grid-cols-2">
        <div data-testid="project-confirmed">
          <dt className="t-label">{t.confirmed}</dt>
          <dd>
            {confirmed ? (
              <>
                {fillText(t.confirmedItems[confirmed.kind], confirmed)}
                <span className="block text-body-sm text-fg-muted">{day(confirmed.at, locale)}, {t.confirmedBy[confirmed.by]}</span>
              </>
            ) : (
              <span className="text-fg-muted">{t.confirmedNone}</span>
            )}
          </dd>
        </div>
        <div data-testid="project-next">
          <dt className="t-label">{t.next}</dt>
          <dd>
            {next ? (
              <>
                {next.title}
                <span className="block text-body-sm text-fg-muted">
                  {next.in_progress ? t.nextNow : t.nextLater}
                  {next.indicative_timing && `. ${t.timing}: ${next.indicative_timing}`}
                </span>
              </>
            ) : (
              <span className="text-fg-muted">{t.nextNone}</span>
            )}
          </dd>
        </div>
        <div data-testid="project-dependencies">
          <dt className="t-label">{t.dependencies}</dt>
          <dd>
            {overview.dependencies.length === 0 ? (
              <span className="text-fg-muted">{t.dependenciesNone}</span>
            ) : (
              <ul className="grid list-disc gap-1 pl-5">
                {overview.dependencies.map((item, index) => (
                  <li key={`${item.text}-${index}`}>
                    {item.text}{" "}
                    <span className="text-body-sm text-fg-muted">
                      ({t.dependencyFrom[item.who]}{item.stage && `, ${fillText(t.forStage, { stage: item.stage })}`})
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </dd>
        </div>
        {documents && (
          <div data-testid="project-documents-count">
            <dt className="t-label">{t.documents}</dt>
            <dd>
              {fillText(t.documentsLine, { total: documents.total, waiting: documents.waiting_decision, changed: documents.changed_since_review })}{" "}
              <a href="#p-documents" className="text-body-sm underline">{t.documentsLink}</a>
            </dd>
          </div>
        )}
      </dl>
    </Block>
  );
}

export function ProjectResults({ locale, results }: { locale: Locale; results: Result[] }) {
  const t = deliveryTexts[locale].results;
  if (!results.length) return null;
  return (
    <Block id="results" title={t.title}>
      <p className="max-w-3xl text-body-sm text-fg-muted">{t.lead}</p>
      <ol className="grid gap-3" data-testid="project-results">
        {results.map((result) => (
          <li key={result.criterion} data-state={result.state} className="card grid gap-1 p-4">
            <span className="font-semibold">{result.text}</span>
            <span className="text-body-sm"><strong>{t.states[result.state]}</strong></span>
            {result.links.map((link) => (
              <span key={link.id} className="text-body-sm text-fg-secondary" data-link={link.kind}>
                {link.title === null
                  ? t.missing
                  : fillText(link.kind === "document" ? t.document : t.stage, link)}
                {result.links.length > 1 && link.title !== null && ` (${t.states[link.state].toLocaleLowerCase(locale)})`}
              </span>
            ))}
          </li>
        ))}
      </ol>
    </Block>
  );
}

export function ProjectHandover({ locale, handover }: { locale: Locale; handover: Handover }) {
  const t = deliveryTexts[locale].handover;
  return (
    <Block id="handover" title={t.title}>
      <p className="max-w-3xl text-body-sm text-fg-muted">
        {t.lead} {fillText(t.published, { date: day(handover.updated_at, locale) })}
      </p>
      <dl className="grid gap-3 md:grid-cols-2" data-testid="project-handover">
        {handover.items.map((item) => (
          <div key={item.key} data-key={item.key} data-state={item.state} className="card grid content-start gap-1 p-4">
            <dt className="font-semibold">{t.keys[item.key]}</dt>
            <dd className="grid gap-1">
              <span className="text-body-sm">
                <strong>{t.states[item.state]}</strong>
                {item.state !== "not_applicable" && <span className="text-fg-muted"> · {t.holder}: {t.holders[item.holder]}</span>}
              </span>
              {item.note && <span className="text-body-sm text-fg-secondary">{item.note}</span>}
              {item.document && (
                <a href="#p-documents" className="text-body-sm underline">{t.document}: {item.document.title}</a>
              )}
            </dd>
          </div>
        ))}
      </dl>
    </Block>
  );
}

export function ProjectChanges<T>({
  locale,
  projectId,
  changes,
  answerable,
  network,
  onDone,
  onLost,
}: {
  locale: Locale;
  projectId: string;
  changes: Change[];
  /** False on a completed project: nobody answers a change any more, whatever the role. */
  answerable: boolean;
  network: string;
  onDone: (project: T) => void;
  /** The answer was refused because the change, the project or the access is different now: ask the server again. */
  onLost: () => void;
}) {
  const t = deliveryTexts[locale].changes;
  // Kept here and not in the form: after a refusal the change is loaded again and the form starts anew.
  const [problem, setProblem] = useState<{ id: string; text: string } | null>(null);
  return (
    <Block id="changes" title={t.title}>
      <p className="max-w-3xl text-body-sm text-fg-muted">{t.lead}</p>
      {changes.length === 0 ? (
        <p className="text-fg-muted">{t.none}</p>
      ) : (
        <ul className="grid gap-4" data-testid="project-changes">
          {changes.map((change) => (
            <li key={change.id} data-state={change.state} className="card grid gap-3 p-4">
              <header className="grid gap-1">
                <h4 className="font-semibold">{change.title}</h4>
                <p className="text-body-sm text-fg-muted">
                  {fillText(t.number, { number: change.number })} · <strong>{t.states[change.state]}</strong>
                  {change.decided_at && ` · ${change.decided_by ? `${t.decidedBy[change.decided_by]}, ` : ""}${day(change.decided_at, locale)}`}
                </p>
              </header>
              <dl className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <dt className="t-label">{t.scope}</dt>
                  <dd className="whitespace-pre-wrap">{change.scope_impact}</dd>
                  {change.base_scope_version && (
                    <dd className="text-body-sm text-fg-muted">{fillText(t.base, { version: change.base_scope_version })}</dd>
                  )}
                </div>
                {change.reason && (
                  <div className="sm:col-span-2">
                    <dt className="t-label">{t.reason}</dt>
                    <dd className="whitespace-pre-wrap">{change.reason}</dd>
                  </div>
                )}
                <div>
                  <dt className="t-label">{t.price}</dt>
                  <dd data-field="price">
                    {fillText(t.prices[change.price_kind], { amount: change.price_amount && money(change.price_amount, change.currency, locale) })}
                  </dd>
                  {change.price_amount && <dd data-field="tax" className="text-body-sm text-fg-muted">{t.tax}</dd>}
                </div>
                <div>
                  <dt className="t-label">{t.time}</dt>
                  <dd data-field="time">{fillText(t.times[change.time_kind], { days: change.time_days })}</dd>
                </div>
              </dl>
              {change.decision_note && <p className="text-body-sm text-fg-secondary">{change.decision_note}</p>}
              {change.can_decide && (
                // The key makes a changed proposal a new form: a tick given for the old text does not carry over.
                <ChangeDecision
                  key={change.revision}
                  locale={locale}
                  projectId={projectId}
                  change={change}
                  network={network}
                  onDone={onDone}
                  onLost={onLost}
                  onProblem={(text) => setProblem(text ? { id: change.id, text } : null)}
                />
              )}
              {problem?.id === change.id && <Alert tone="error" role="alert">{problem.text}</Alert>}
              {answerable && change.state === "proposed" && !change.can_decide && (
                <p className="text-body-sm text-fg-muted">{deliveryTexts[locale].overview.ownersOnly}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </Block>
  );
}

function ChangeDecision<T>({
  locale,
  projectId,
  change,
  network,
  onDone,
  onLost,
  onProblem,
}: {
  locale: Locale;
  projectId: string;
  change: Change;
  network: string;
  onDone: (project: T) => void;
  onLost: () => void;
  onProblem: (text: string | null) => void;
}) {
  const t = deliveryTexts[locale].changes;
  const [confirmed, setConfirmed] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<"agree" | "decline" | null>(null);

  function problem(reason: unknown): string {
    if (!(reason instanceof AccountError)) return network;
    if (reason.code === "change_stale") return t.stale;
    if (reason.code === "change_closed") return t.closed;
    if (reason.code === "note_required") return t.noteRequired;
    if (reason.code === "role_not_allowed") return deliveryTexts[locale].overview.ownersOnly;
    return reason.status === 422 ? t.text : t.refused;
  }

  async function decide(decision: "agree" | "decline", event: FormEvent) {
    event.preventDefault();
    onProblem(null);
    if (!confirmed) return onProblem(t.confirmNeeded);
    if (decision === "decline" && note.trim().length < 3) return onProblem(t.noteRequired);
    setBusy(decision);
    try {
      onDone(
        await projectsFetch<T>(`/${projectId}/changes/${change.id}/decision`, locale, network, {
          method: "POST",
          body: { expected_revision: change.revision, decision, note: note.trim() || null },
        }),
      );
    } catch (reason) {
      onProblem(problem(reason));
      if (accessLost(reason) || (reason instanceof AccountError && reason.status === 409)) onLost();
    } finally {
      setBusy(null);
    }
  }

  return (
    <form method="post" className="grid max-w-2xl gap-3 rounded-lg border border-line p-3" aria-label={t.states.proposed} data-testid="change-decision">
      <label className="flex items-start gap-2 text-body-sm">
        <input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} className="mt-1" />
        <span>{t.statement}</span>
      </label>
      <label className="grid min-w-0 gap-1 text-body-sm">
        <span>{t.note}</span>
        <textarea value={note} onChange={(event) => setNote(event.target.value)} maxLength={1000} rows={2} className="max-w-full" />
        <span className="text-fg-muted">{t.noteHint}</span>
      </label>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" onClick={(event) => void decide("agree", event)} loading={busy === "agree"} loadingLabel={t.sending}>
          {t.agree}
        </Button>
        <Button type="submit" variant="secondary" onClick={(event) => void decide("decline", event)} loading={busy === "decline"} loadingLabel={t.sending}>
          {t.decline}
        </Button>
      </div>
    </form>
  );
}
