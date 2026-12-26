"use client";

import { useRef, useState } from "react";

import { useAdminI18n } from "@/components/admin/AdminI18n";
import { useCrmFeatures } from "@/components/admin/CrmFeaturesContext";
import { buttonClass } from "@/components/ui/primitives";
import { proposalTexts } from "@/i18n/admin/proposals";
import { adminFetch, ApiError } from "@/lib/admin-api";
import type { DiffItem, Proposal, ProposalDiff } from "@/lib/opportunity-types";

/** Comparison of two versions, the PDF of the current one and a new version of an approved proposal. */
export function ProposalVersions({ proposal, sectionName, onRevised }: { proposal: Proposal; sectionName: (section: string) => string; onRevised: (created: Proposal) => void }) {
  const { locale } = useAdminI18n();
  const { proposal_documents: documents } = useCrmFeatures();
  const t = proposalTexts[locale];
  const base = `/api/admin/leads/${proposal.lead_id}/proposals/${proposal.id}`;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function revise() {
    setBusy(true);
    setError(null);
    try {
      onRevised(await adminFetch<Proposal>(`${base}/revise`, { method: "POST", body: JSON.stringify({ expected_revision: proposal.revision }) }));
    } catch (reason) {
      setError(reason instanceof ApiError ? (t.errors[reason.code] ?? reason.message) : t.errors.opportunity_stale);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {proposal.versions.length > 1 && <Comparison proposal={proposal} base={base} sectionName={sectionName} />}
      {documents && (
        <section aria-label={t.document.title} className="grid gap-2" data-testid="proposal-documents">
          <h3 className="text-sm font-semibold">{t.document.title}</h3>
          <p className="text-sm text-slate-400">{t.document.lead}</p>
          <div className="flex flex-wrap gap-2">
            {(["client", "internal"] as const).map((audience) => (
              <a key={audience} className={buttonClass("secondary", "sm")} href={`${base}/document?version=${proposal.current_version}&audience=${audience}`} target="_blank" rel="noopener">
                {t.document[audience]}
              </a>
            ))}
          </div>
        </section>
      )}
      {documents && proposal.status === "approved" && (
        <section aria-label={t.revise.action} className="grid gap-2">
          <p className="text-sm text-slate-400">{t.revise.lead}</p>
          <div>
            <button type="button" className={buttonClass("secondary", "sm")} disabled={busy} onClick={() => void revise()}>
              {t.revise.action}
            </button>
          </div>
          {error && (
            <p role="alert" className="text-sm text-rose-300">
              {error}
            </p>
          )}
        </section>
      )}
    </>
  );
}

function Comparison({ proposal, base, sectionName }: { proposal: Proposal; base: string; sectionName: (section: string) => string }) {
  const { t: dict, locale } = useAdminI18n();
  const t = proposalTexts[locale].compare;
  const numbers = proposal.versions.map((version) => version.number).sort((a, b) => a - b);
  const [from, setFrom] = useState(numbers[numbers.length - 2]);
  const [to, setTo] = useState(numbers[numbers.length - 1]);
  const [diff, setDiff] = useState<ProposalDiff | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The number of the newest request. An answer to an earlier one belongs to other versions and is not shown.
  const newest = useRef(0);

  async function run() {
    const request = (newest.current += 1);
    setError(null);
    try {
      const result = await adminFetch<ProposalDiff>(`${base}/diff?from=${from}&to=${to}`);
      if (request === newest.current) setDiff(result);
    } catch (reason) {
      if (request === newest.current) setError(reason instanceof ApiError ? reason.message : dict.common.unexpected);
    }
  }

  const items = (label: string, list: DiffItem[], tone: string) =>
    list.length > 0 && (
      <div>
        <p className="text-xs text-slate-400">{label}</p>
        <ul className={`grid list-disc gap-1 break-words pl-5 ${tone}`}>
          {list.map((item, index) => (
            <li key={index}>
              {item.label && <span className="font-semibold">{t.parties[item.label] ?? item.label}: </span>}
              {item.text}
            </li>
          ))}
        </ul>
      </div>
    );

  return (
    <section aria-label={t.title} className="grid gap-3" data-testid="proposal-compare">
      <h3 className="text-sm font-semibold">{t.title}</h3>
      <div className="flex flex-wrap items-end gap-3 text-sm">
        {(
          [
            [t.from, from, setFrom],
            [t.to, to, setTo],
          ] as const
        ).map(([label, value, set]) => (
          <label key={label} className="grid gap-1.5">
            <span>{label}</span>
            <select
              className="field w-auto"
              value={value}
              onChange={(event) => {
                newest.current += 1;
                set(Number(event.target.value));
                setDiff(null);
                setError(null);
              }}
            >
              {numbers.map((number) => (
                <option key={number} value={number}>
                  {number}
                </option>
              ))}
            </select>
          </label>
        ))}
        <button type="button" className={buttonClass("secondary", "sm")} onClick={() => void run()}>
          {t.run}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-sm text-rose-300">
          {error}
        </p>
      )}
      {diff && (
        <div role="status" className="grid gap-4 text-sm" data-testid="proposal-diff">
          {diff.changes.length === 0 && <p>{t.none}</p>}
          {diff.changes.map((change, index) => (
            <article key={`${change.section}-${change.field}-${index}`} className="grid gap-2 rounded-lg border border-white/[0.08] p-3" data-group={change.group}>
              <h4 className="font-semibold">
                {t.groups[change.group]}
                {change.group !== "internal" && (
                  <span className="font-normal text-slate-400">
                    {" "}
                    · {change.section === "commercial" && change.field ? (dict.proposals.commercial[change.field as keyof typeof dict.proposals.commercial] ?? change.field) : sectionName(change.section)}
                  </span>
                )}
              </h4>
              {(change.before !== null || change.after !== null) && (
                <dl className="grid gap-2 sm:grid-cols-2">
                  <div>
                    <dt className="text-xs text-slate-400">{t.before}</dt>
                    <dd className="whitespace-pre-wrap break-words text-rose-200">{change.before || t.empty}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-slate-400">{t.after}</dt>
                    <dd className="whitespace-pre-wrap break-words text-emerald-200">{change.after || t.empty}</dd>
                  </div>
                </dl>
              )}
              {items(t.removed, change.removed, "text-rose-200")}
              {items(t.added, change.added, "text-emerald-200")}
              {change.reordered && <p className="text-slate-400">{t.reordered}</p>}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
