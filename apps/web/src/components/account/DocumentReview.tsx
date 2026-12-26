"use client";

import { useId, useState } from "react";

import { Alert, Button } from "@/components/ui/primitives";
import type { Locale } from "@/i18n/config";
import { deliveryTexts, fillText } from "@/i18n/project-delivery";
import { projectTexts } from "@/i18n/projects";
import { AccountError, projectsFetch } from "@/lib/account-api";

type Pair<T> = { before: T; after: T };
export type SinceReview = {
  reviewed_version: number | null;
  reviewed_at: string | null;
  current_version: number;
  up_to_date: boolean;
  reviewed_version_available: boolean;
  compared_with: number | null;
  new_versions: { number: number; published_at: string | null; note: string | null }[];
  same_content: boolean;
  file_name: Pair<string> | null;
  file_type: Pair<string> | null;
  file_size: Pair<number> | null;
  new_team_comments: number;
  approved_version: number | null;
};

const day = (value: string | null, locale: Locale) => (value ? new Date(value).toLocaleDateString(locale === "bg" ? "bg-BG" : "en-GB") : "");

/** "What changed since your last review" of one document, and the personal mark that starts the comparison anew. */
export function DocumentReview<T>({
  locale,
  projectId,
  documentId,
  since,
  size,
  onChanged,
  onFailed,
}: {
  locale: Locale;
  projectId: string;
  documentId: string;
  since: SinceReview;
  size: (bytes: number) => string;
  onChanged: (view: T) => void;
  onFailed: (reason: unknown) => void;
}) {
  const t = deliveryTexts[locale].review;
  const network = projectTexts[locale].network;
  const heading = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const reviewed = since.reviewed_version !== null;
  // The person's own upload with nothing new from the team: there is nothing to compare.
  if (!reviewed && since.up_to_date && since.new_team_comments === 0) return null;

  async function mark() {
    setError(null);
    setBusy(true);
    try {
      onChanged(
        await projectsFetch<T>(`/${projectId}/documents/${documentId}/review`, locale, network, {
          method: "POST",
          body: { version: since.current_version },
        }),
      );
    } catch (reason) {
      setError(!(reason instanceof AccountError) || reason.status === 0 ? network : reason.code === "version_conflict" ? t.stale : t.failed);
      onFailed(reason);
    } finally {
      setBusy(false);
    }
  }

  const facts = [
    since.same_content && t.same,
    since.file_name && fillText(t.name, since.file_name),
    since.file_type && fillText(t.type, since.file_type),
    since.file_size && fillText(t.size, { before: size(since.file_size.before), after: size(since.file_size.after) }),
  ].filter((line): line is string => Boolean(line));

  return (
    <section className="grid gap-2 rounded-lg border border-line p-3 text-body-sm" aria-labelledby={heading} data-testid="document-review" data-current={since.up_to_date}>
      <h5 id={heading} className="t-label">{t.title}</h5>
      {!reviewed && !since.up_to_date && <p>{t.never}</p>}
      {reviewed && (
        <p>
          {since.up_to_date
            ? fillText(t.none, { date: day(since.reviewed_at, locale) })
            : fillText(t.since, { version: since.reviewed_version, date: day(since.reviewed_at, locale) })}
        </p>
      )}
      {!since.reviewed_version_available && <p>{t.gone}</p>}
      {!since.up_to_date && since.compared_with !== null && (
        <>
          <p>{fillText(t.compared, { version: since.compared_with })}</p>
          <ul className="grid list-disc gap-1 pl-5" data-testid="document-changes">
            {since.new_versions.map((item) => (
              <li key={item.number}>
                {fillText(t.version, { version: item.number, date: day(item.published_at, locale) })}: {item.note ?? t.noNote}
              </li>
            ))}
            {facts.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </>
      )}
      {!since.up_to_date && since.approved_version !== null && <p>{fillText(t.approved, { version: since.approved_version })}</p>}
      {since.new_team_comments > 0 && <p>{fillText(t.comments, { count: since.new_team_comments })}</p>}
      {(!since.up_to_date || since.new_team_comments > 0) && (
        <div className="grid justify-items-start gap-1">
          <Button size="sm" variant="secondary" onClick={() => void mark()} loading={busy}>
            {fillText(t.mark, { version: since.current_version })}
          </Button>
          <span className="text-fg-muted">{t.hint}</span>
        </div>
      )}
      {error && <Alert tone="error" role="alert">{error}</Alert>}
    </section>
  );
}
