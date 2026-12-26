"use client";

import { type FormEvent, useId, useState } from "react";

import type { Change, Handover, Result } from "@/components/account/ProjectDelivery";
import { useAdminI18n } from "@/components/admin/AdminI18n";
import { Panel } from "@/components/admin/ui";
import { useVersionedForm } from "@/components/admin/use-versioned-form";
import { Alert, Button, buttonClass } from "@/components/ui/primitives";
import { fmt } from "@/i18n/admin";
import { adminDeliveryTexts } from "@/i18n/admin/project-delivery";
import { deliveryTexts } from "@/i18n/project-delivery";
import { adminFetch, ApiError } from "@/lib/admin-api";
import { formatDateTime } from "@/lib/format";
import { useAdminData } from "@/lib/use-admin-data";

export type StaffChange = Change & { request_id: string | null };
type HandoverLine = Handover["items"][number] & { internal_note: string | null; document_id: string | null };
export type StaffHandover = { published_at: string | null; updated_at: string | null; items: HandoverLine[]; blocking: HandoverLine["key"][] };
export type DeliveryProject = {
  id: string;
  revision: number;
  milestones: { id: string | null; title: string }[];
  events: { id: string; kind: string; body: string | null; state: string | null }[];
  results: Result[];
  /** null while scope changes are switched off. */
  changes: StaffChange[] | null;
  handover: StaffHandover;
};
type Props<P> = { project: P; canWrite: boolean; onDone: (project: P) => void };
type Notice = { ok: boolean; text: string } | null;

export function deliveryProblem(error: unknown, locale: "bg" | "en"): string {
  const t = adminDeliveryTexts[locale];
  return error instanceof ApiError ? (t.errors[error.code] ?? error.message) : t.failed;
}

/** One staff write that answers with the whole project again. */
function useSend<P extends DeliveryProject>(project: P, onDone: (project: P) => void) {
  const { locale } = useAdminI18n();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  async function send(path: string, method: "POST" | "PUT", body: object): Promise<P | null> {
    setBusy(true);
    setNotice(null);
    try {
      const next = await adminFetch<P>(`/api/admin/projects/${project.id}${path}`, { method, body: JSON.stringify(body) });
      onDone(next);
      setNotice({ ok: true, text: adminDeliveryTexts[locale].saved });
      return next;
    } catch (error) {
      setNotice({ ok: false, text: deliveryProblem(error, locale) });
      return null;
    } finally {
      setBusy(false);
    }
  }
  const alert = notice && (
    <Alert tone={notice.ok ? "success" : "error"} role={notice.ok ? "status" : "alert"}>
      {notice.text}
    </Alert>
  );
  return { busy, send, alert };
}

type DocumentOption = { id: string; title: string; archived: boolean };
/** The project's documents to choose from; empty while documents are switched off (the API answers 404). */
function useDocuments(projectId: string) {
  const { data, reload } = useAdminData<{ documents: DocumentOption[] }>(`/api/admin/projects/${encodeURIComponent(projectId)}/documents`);
  return { documents: (data?.documents ?? []).filter((item) => !item.archived), reload };
}

export function ProjectDeliveryAdmin<P extends DeliveryProject>(props: Props<P>) {
  return (
    <>
      <Results {...props} />
      {props.project.changes && <Changes {...props} changes={props.project.changes} />}
      <HandoverEditor {...props} />
    </>
  );
}

function Results<P extends DeliveryProject>({ project, canWrite, onDone }: Props<P>) {
  const { locale } = useAdminI18n();
  const t = adminDeliveryTexts[locale].results;
  const labels = deliveryTexts[locale].results;
  const { busy, send, alert } = useSend(project, onDone);
  const { documents, reload } = useDocuments(project.id);
  type Link = { criterion: number; kind: "document" | "stage"; id: string; title: string | null };
  const saved = (from: P): Link[] => from.results.flatMap((row) => row.links.map((link) => ({ criterion: row.criterion, kind: link.kind, id: link.id, title: link.title })));
  const { value: links, setValue: setLinks, version, commit } = useVersionedForm(project.revision, saved(project), (list) => list.map((link) => [link.criterion, link.kind, link.id]));
  const stages = project.milestones.filter((row): row is { id: string; title: string } => row.id !== null);

  function add(criterion: number, value: string) {
    const [kind, id] = value.split(":");
    if ((kind !== "document" && kind !== "stage") || links.some((link) => link.criterion === criterion && link.id === id)) return;
    const title = (kind === "document" ? documents : stages).find((item) => item.id === id)?.title ?? null;
    setLinks((list) => [...list, { criterion, kind, id, title }]);
  }
  async function save() {
    const next = await send("/results", "PUT", {
      expected_revision: version,
      links: links.map((link) => ({ criterion: link.criterion, ...(link.kind === "document" ? { document_id: link.id } : { milestone_id: link.id }) })),
    });
    if (next) commit(next.revision, saved(next));
  }

  return (
    <Panel title={t.title}>
      <div className="grid gap-4" data-testid="results-editor">
        <p className="text-sm text-slate-400">{t.lead}</p>
        {project.results.length === 0 && <p className="text-sm text-slate-400">{t.none}</p>}
        <ol className="grid gap-4 text-sm">
          {project.results.map((row) => (
            <li key={row.criterion} className="grid gap-2" data-criterion={row.criterion}>
              <span className="font-medium">
                {row.criterion + 1}. {row.text} <span className="text-slate-400">({labels.states[row.state]})</span>
              </span>
              <ul className="grid gap-1">
                {links.filter((link) => link.criterion === row.criterion).map((link) => (
                  <li key={link.id} className="flex flex-wrap items-center gap-2">
                    <span>{link.title ?? t.gone}</span>
                    {canWrite && (
                      <button type="button" className={buttonClass("secondary", "sm")} onClick={() => setLinks((list) => list.filter((item) => item !== link))}>
                        {fmt(t.remove, { title: link.title ?? t.gone })}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              {canWrite && (
                <select className="field max-w-md" aria-label={fmt(t.add, { number: row.criterion + 1 })} value="" onFocus={reload} onChange={(event) => add(row.criterion, event.target.value)}>
                  <option value="">{t.choose}</option>
                  {documents.length > 0 && (
                    <optgroup label={t.documents}>
                      {documents.map((item) => <option key={item.id} value={`document:${item.id}`}>{item.title}</option>)}
                    </optgroup>
                  )}
                  {stages.length > 0 && (
                    <optgroup label={t.stages}>
                      {stages.map((item) => <option key={item.id} value={`stage:${item.id}`}>{item.title}</option>)}
                    </optgroup>
                  )}
                </select>
              )}
            </li>
          ))}
        </ol>
        {canWrite && project.results.length > 0 && (
          <div>
            <Button size="sm" loading={busy} onClick={() => void save()}>{t.save}</Button>
          </div>
        )}
        {alert}
      </div>
    </Panel>
  );
}

const EMPTY = { title: "", reason: "", scope: "", price: "none" as Change["price_kind"], amount: "", time: "none" as Change["time_kind"], days: "", request: "" };

function Changes<P extends DeliveryProject>({ project, canWrite, onDone, changes }: Props<P> & { changes: StaffChange[] }) {
  const { locale } = useAdminI18n();
  const t = adminDeliveryTexts[locale].changes;
  const labels = deliveryTexts[locale].changes;
  const { busy, send, alert } = useSend(project, onDone);
  const [form, setForm] = useState(EMPTY);
  const [editing, setEditing] = useState<StaffChange | null>(null);
  const set = (change: Partial<typeof EMPTY>) => setForm((current) => ({ ...current, ...change }));
  const requests = project.events.filter((event) => event.kind === "change_request");
  const id = useId();
  const priced = form.price === "increase" || form.price === "decrease";
  const timed = form.time === "longer" || form.time === "shorter";

  function start(change: StaffChange) {
    setEditing(change);
    setForm({
      title: change.title,
      reason: change.reason ?? "",
      scope: change.scope_impact,
      price: change.price_kind,
      amount: change.price_amount ?? "",
      time: change.time_kind,
      days: change.time_days ? String(change.time_days) : "",
      request: change.request_id ?? "",
    });
  }
  function stop() {
    setEditing(null);
    setForm(EMPTY);
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    const body = {
      title: form.title.trim(),
      reason: form.reason.trim(),
      scope_impact: form.scope.trim(),
      price_kind: form.price,
      price_amount: priced ? form.amount.trim().replace(",", ".") : null,
      time_kind: form.time,
      time_days: timed ? Number(form.days) : null,
      request_id: form.request || null,
      ...(editing ? { expected_revision: editing.revision } : {}),
    };
    if (await send(editing ? `/changes/${editing.id}` : "/changes", editing ? "PUT" : "POST", body)) stop();
  }
  const step = (change: StaffChange, action: "propose" | "withdraw") => void send(`/changes/${change.id}/${action}`, "POST", { expected_revision: change.revision });

  return (
    <Panel title={t.title}>
      <div className="grid gap-4 text-sm" data-testid="changes-admin">
        <p className="text-slate-400">{t.lead}</p>
        {changes.length === 0 ? (
          <p className="text-slate-400">{t.none}</p>
        ) : (
          <ul className="grid gap-3">
            {changes.map((change) => (
              <li key={change.id} data-state={change.state} className="grid gap-1 rounded-lg border border-white/[0.08] p-3">
                <span className="font-medium">
                  {change.number}. {change.title} <span className="text-slate-400">({labels.states[change.state]})</span>
                </span>
                <span className="whitespace-pre-wrap text-slate-300">{change.scope_impact}</span>
                <span className="text-slate-400">
                  {t.fields.price}: {t.prices[change.price_kind]}{change.price_amount && ` (${change.price_amount} ${change.currency})`} · {t.fields.time}: {t.times[change.time_kind]}
                  {change.time_days && ` (${change.time_days})`}
                </span>
                {change.price_amount && <span className="text-slate-400">{labels.tax}</span>}
                {change.decision_note && <span className="text-slate-300">{fmt(t.note, { note: change.decision_note })}</span>}
                {canWrite && (change.state === "draft" || change.state === "proposed") && (
                  <span className="mt-1 flex flex-wrap gap-2">
                    {change.state === "draft" && (
                      <>
                        <button type="button" className={buttonClass("secondary", "sm")} disabled={busy} onClick={() => start(change)}>{t.editButton}</button>
                        <button type="button" className={buttonClass("primary", "sm")} disabled={busy || editing?.id === change.id} aria-describedby={editing?.id === change.id ? id : undefined} onClick={() => step(change, "propose")}>{t.propose}</button>
                      </>
                    )}
                    <button type="button" className={buttonClass("secondary", "sm")} disabled={busy} onClick={() => step(change, "withdraw")}>{t.withdraw}</button>
                  </span>
                )}
                {editing?.id === change.id && change.state === "draft" && canWrite && <span id={id} className="text-amber-200">{t.beingEdited}</span>}
              </li>
            ))}
          </ul>
        )}
        {canWrite && (
          <form method="post" onSubmit={save} className="grid max-w-2xl gap-3 sm:grid-cols-2" data-testid="change-form">
            <h3 className="font-semibold sm:col-span-2">{editing ? fmt(t.edit, { number: editing.number }) : t.create}</h3>
            <label className="grid gap-1.5 sm:col-span-2">
              <span>{t.fields.title}</span>
              <input className="field" required minLength={3} maxLength={200} value={form.title} onChange={(event) => set({ title: event.target.value })} />
            </label>
            <label className="grid gap-1.5 sm:col-span-2">
              <span>{t.fields.scope}</span>
              <textarea className="field" rows={3} required minLength={3} maxLength={2000} value={form.scope} onChange={(event) => set({ scope: event.target.value })} />
            </label>
            <label className="grid gap-1.5 sm:col-span-2">
              <span>{t.fields.reason}</span>
              <textarea className="field" rows={2} maxLength={1000} value={form.reason} onChange={(event) => set({ reason: event.target.value })} />
            </label>
            <label className="grid gap-1.5">
              <span>{t.fields.price}</span>
              <select className="field" value={form.price} onChange={(event) => set({ price: event.target.value as typeof form.price })}>
                {(["none", "increase", "decrease", "to_be_quoted"] as const).map((value) => <option key={value} value={value}>{t.prices[value]}</option>)}
              </select>
            </label>
            {priced && (
              <label className="grid gap-1.5">
                <span>{t.fields.amount}</span>
                <input className="field" inputMode="decimal" required pattern="\d{1,7}([.,]\d{1,2})?" value={form.amount} onChange={(event) => set({ amount: event.target.value })} />
              </label>
            )}
            <label className="grid gap-1.5 sm:col-start-1">
              <span>{t.fields.time}</span>
              <select className="field" value={form.time} onChange={(event) => set({ time: event.target.value as typeof form.time })}>
                {(["none", "longer", "shorter", "unknown"] as const).map((value) => <option key={value} value={value}>{t.times[value]}</option>)}
              </select>
            </label>
            {timed && (
              <label className="grid gap-1.5">
                <span>{t.fields.days}</span>
                <input className="field" type="number" required min={1} max={730} value={form.days} onChange={(event) => set({ days: event.target.value })} />
              </label>
            )}
            {requests.length > 0 && (
              <label className="grid gap-1.5 sm:col-span-2">
                <span>{t.fields.request}</span>
                <select className="field" value={form.request} onChange={(event) => set({ request: event.target.value })}>
                  <option value="">{t.fields.noRequest}</option>
                  {requests.map((event) => <option key={event.id} value={event.id}>{(event.body ?? "").slice(0, 80)}</option>)}
                </select>
              </label>
            )}
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              <Button type="submit" size="sm" loading={busy}>{t.save}</Button>
              {editing && <button type="button" className={buttonClass("secondary", "sm")} onClick={stop}>{t.cancel}</button>}
            </div>
          </form>
        )}
        {alert}
      </div>
    </Panel>
  );
}

/** The list as the API takes it; also what counts as a change of the form. */
const handoverLines = (items: HandoverLine[]) =>
  items.map((row) => ({
    key: row.key,
    state: row.state,
    holder: row.holder,
    note: (row.note ?? "").trim(),
    internal_note: (row.internal_note ?? "").trim(),
    document_id: row.document_id,
  }));

function HandoverEditor<P extends DeliveryProject>({ project, canWrite, onDone }: Props<P>) {
  const { locale } = useAdminI18n();
  const t = adminDeliveryTexts[locale].handover;
  const labels = deliveryTexts[locale].handover;
  const { busy, send, alert } = useSend(project, onDone);
  const { documents, reload } = useDocuments(project.id);
  const { value: items, setValue: setItems, version, dirty, commit } = useVersionedForm(project.revision, project.handover.items, handoverLines);
  const id = useId();
  const set = (key: HandoverLine["key"], change: Partial<HandoverLine>) => setItems((list) => list.map((row) => (row.key === key ? { ...row, ...change } : row)));
  const { published_at: published, blocking } = project.handover;

  async function save(event: FormEvent) {
    event.preventDefault();
    const next = await send("/handover", "PUT", { expected_revision: version, items: handoverLines(items) });
    if (next) commit(next.revision, next.handover.items);
  }
  // What keeps the list from being shown. Hiding it is always possible: that publishes nothing.
  const reasons = published
    ? []
    : [
        ...(blocking.length > 0 ? [{ id: `${id}-blocking`, text: fmt(t.blocking, { lines: blocking.map((key) => labels.keys[key]).join(", ") }) }] : []),
        ...(dirty ? [{ id: `${id}-unsaved`, text: t.unsaved }] : []),
      ];

  return (
    <Panel title={t.title}>
      <form method="post" onSubmit={save} className="grid gap-4 text-sm" data-testid="handover-editor" data-published={published !== null}>
        <p className="text-slate-400">{t.lead}</p>
        <p>{published ? fmt(t.visible, { date: formatDateTime(published, locale) }) : t.hidden}</p>
        {items.map((row) => (
          <fieldset key={row.key} disabled={!canWrite} data-key={row.key} className="grid gap-2 rounded-lg border border-white/[0.08] p-3 sm:grid-cols-2">
            <legend className="px-1 font-medium">{labels.keys[row.key]}</legend>
            <label className="grid gap-1">
              <span>{t.state}</span>
              <select className="field" value={row.state} onChange={(event) => set(row.key, { state: event.target.value as HandoverLine["state"] })}>
                {(["pending", "ready", "handed_over", "not_applicable"] as const).map((value) => <option key={value} value={value}>{labels.states[value]}</option>)}
              </select>
            </label>
            <label className="grid gap-1">
              <span>{t.holder}</span>
              <select className="field" value={row.holder} onChange={(event) => set(row.key, { holder: event.target.value as HandoverLine["holder"] })}>
                {(["client", "studio", "shared", "third_party"] as const).map((value) => <option key={value} value={value}>{labels.holders[value]}</option>)}
              </select>
            </label>
            <label className="grid gap-1">
              <span>{t.note}</span>
              <input className="field" maxLength={300} value={row.note ?? ""} onChange={(event) => set(row.key, { note: event.target.value })} />
            </label>
            <label className="grid gap-1">
              <span>{t.internal}</span>
              <input className="field" maxLength={500} value={row.internal_note ?? ""} onChange={(event) => set(row.key, { internal_note: event.target.value })} />
            </label>
            {(documents.length > 0 || row.document_id) && (
              <label className="grid gap-1 sm:col-span-2">
                <span>{t.document}</span>
                <select className="field" value={row.document_id ?? ""} onFocus={reload} onChange={(event) => set(row.key, { document_id: event.target.value || null })}>
                  <option value="">{t.noDocument}</option>
                  {row.document && !documents.some((item) => item.id === row.document_id) && <option value={row.document.id}>{row.document.title}</option>}
                  {documents.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
                </select>
              </label>
            )}
          </fieldset>
        ))}
        {reasons.map((reason) => <p key={reason.id} id={reason.id} className="text-amber-200">{reason.text}</p>)}
        {canWrite && (
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" loading={busy}>{t.save}</Button>
            <button
              type="button"
              className={buttonClass("secondary", "sm")}
              disabled={busy || reasons.length > 0}
              aria-describedby={reasons.map((reason) => reason.id).join(" ") || undefined}
              onClick={() => void send("/handover/publication", "POST", { expected_revision: project.revision, published: !published })}
            >
              {published ? t.hide : t.publish}
            </button>
          </div>
        )}
        {alert}
      </form>
    </Panel>
  );
}
