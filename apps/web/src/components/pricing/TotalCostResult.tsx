"use client";

import Link from "next/link";
import { useState } from "react";

import { AddToBrief } from "@/components/brief/AddToBrief";
import { Button, cx } from "@/components/ui/primitives";
import type { Locale } from "@/i18n/config";
import { type TotalCostTexts, totalCostTexts } from "@/i18n/total-cost";
import { calculateTotalCost, type CostComponent, type CostLine, type ExternalKey, HORIZONS, NO_ASSUMPTIONS, type OwnAssumptions, parseOwnAmount } from "@/lib/total-cost";
import { totalCostFacts } from "@/lib/total-cost-brief";
import type { CostContents } from "@/lib/total-cost-contents";

export interface TotalCostState {
  horizon: number;
  setHorizon: (months: number) => void;
  own: OwnAssumptions;
  setOwn: (own: OwnAssumptions) => void;
  /** Used where the support comes from the choice above (the configurator). */
  withSupport: boolean;
  setWithSupport: (on: boolean) => void;
}

/** Period, own assumptions and support on or off. Kept apart from the result, so they stay when the choice above it changes. */
export function useTotalCostState(): TotalCostState {
  const [horizon, setHorizon] = useState<number>(HORIZONS[0]);
  const [own, setOwn] = useState<OwnAssumptions>(NO_ASSUMPTIONS);
  const [withSupport, setWithSupport] = useState(true);
  return { horizon, setHorizon, own, setOwn, withSupport, setWithSupport };
}

/** Euro with cents only when there are any: an own assumption of 60.50 must not be shown as 61. */
export function formatAmount(locale: Locale, value: number): string {
  const digits = Number.isInteger(value) ? 0 : 2;
  return new Intl.NumberFormat(locale === "bg" ? "bg-BG" : "en-IE", { style: "currency", currency: "EUR", minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value);
}

/**
 * The known part of the total over a period, line by line, with what is still without a price. It only shows what
 * lib/total-cost.ts calculated from the given components.
 */
export function TotalCostResult({
  locale,
  components,
  state,
  label,
  contents = {},
  priceNote,
  headingLevel: Heading = "h3",
}: {
  locale: Locale;
  components: CostComponent[];
  state: TotalCostState;
  /** The public name behind a component id. */
  label: (id: string) => string;
  /** What a component includes, by its id (lib/total-cost-contents.ts). */
  contents?: Record<string, CostContents>;
  priceNote?: string;
  headingLevel?: "h3" | "h4";
}) {
  const t = totalCostTexts[locale];
  const { horizon, setHorizon, own, setOwn } = state;
  const result = calculateTotalCost(components, horizon);
  const money = (value: number) => formatAmount(locale, value);
  const partial = result.unknown.length > 0;
  const total = `${result.startingPrices > 0 ? `${t.result.from} ` : ""}${money(result.known)}`;
  const period = (text: string) => text.replace("{n}", String(result.horizon));

  const setAmount = (id: string, value: number | null) => {
    const amounts = Object.fromEntries(Object.entries(own.amounts).filter(([key]) => key !== id));
    setOwn({ ...own, amounts: value === null ? amounts : { ...amounts, [id]: value } });
  };

  return (
    <div className="grid gap-6" data-testid="total-cost-result" data-horizon={result.horizon} data-known={result.known} data-unknown={result.unknown.length}>
      <fieldset>
        <legend className="field-label mb-2">{t.period}</legend>
        <div className="flex flex-wrap gap-2">
          {HORIZONS.map((months) => (
            <label
              key={months}
              className={cx(
                "inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-[var(--radius-md)] border px-3.5 text-body-sm",
                horizon === months ? "border-brand bg-brand/[0.08] text-fg" : "border-line-default bg-surface-page text-fg-secondary",
              )}
            >
              <input type="radio" name="total-cost-period" className="checkbox" checked={horizon === months} onChange={() => setHorizon(months)} />
              {t.months.replace("{n}", String(months))}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="rounded-[var(--radius-lg)] border border-line-default bg-surface-2 p-5">
        <div aria-live="polite" aria-atomic="true">
          <Heading className="t-label" data-testid="total-cost-title">
            {period(partial ? t.result.knownTitle : t.result.fullTitle)}
          </Heading>
          <p className="mt-1 font-display text-3xl font-bold text-fg" data-testid="total-cost-known">
            {result.known > 0 ? total : t.result.nothingKnown}
          </p>
          {partial && <p className="mt-2 text-body-sm text-fg-secondary">{t.result.knownNote.replace("{n}", String(result.unknown.length))}</p>}
        </div>
        {partial && (
          <ul className="mt-2 flex list-disc flex-wrap gap-x-6 gap-y-1 pl-5 text-body-sm text-fg-secondary" data-testid="total-cost-missing" aria-label={t.result.unknownTitle}>
            {result.unknown.map((id) => (
              <li key={id} data-id={id}>
                {label(id)}
              </li>
            ))}
          </ul>
        )}
        {result.startingPrices > 0 && <p className="mt-3 text-body-sm text-fg-muted">{t.result.fromNote}</p>}
        {result.known > 0 && result.knownThirdParty > 0 && (
          <dl className="mt-3 grid gap-1 text-body-sm text-fg-secondary">
            <Split name={t.result.split.studio} value={money(result.knownStudio)} />
            <Split name={t.result.split.third_party} value={money(result.knownThirdParty)} />
          </dl>
        )}
      </div>

      <section className="grid gap-2">
        <Heading className="t-h3">{t.result.linesTitle}</Heading>
        <p className="text-body-sm text-fg-muted">
          {t.needsNote} {partial && t.result.unknownLead}
        </p>
        <ul className="divide-y divide-line-subtle rounded-[var(--radius-lg)] border border-line-subtle" data-testid="total-cost-lines">
          {result.lines.map((line) => (
            <Line
              key={line.id}
              line={line}
              name={label(line.id)}
              contents={contents[line.id]}
              texts={t}
              money={money}
              onAmount={(value) => setAmount(line.id, value)}
              initial={own.amounts[line.id]}
              onDrop={
                line.id.startsWith("external:")
                  ? () => setOwn({ amounts: Object.fromEntries(Object.entries(own.amounts).filter(([key]) => key !== line.id)), dropped: [...own.dropped, line.id.slice(9) as ExternalKey] })
                  : undefined
              }
            />
          ))}
        </ul>
      </section>

      {result.skipped.length > 0 && (
        <section className="grid gap-1 text-body-sm text-fg-muted" data-testid="total-cost-skipped">
          <Heading className="font-semibold text-fg">{t.result.skippedTitle}</Heading>
          <ul className="grid gap-1">
            {result.skipped.map(({ id, because }) => (
              <li key={id}>{t.result.skipped.replace("{item}", label(id)).replace("{because}", label(because))}</li>
            ))}
          </ul>
        </section>
      )}

      {own.dropped.length > 0 && (
        <section className="grid gap-2 text-body-sm" data-testid="total-cost-dropped">
          <Heading className="font-semibold text-fg">{t.own.dropped}</Heading>
          <ul className="flex flex-wrap gap-2">
            {own.dropped.map((key) => (
              <li key={key}>
                <Button variant="secondary" size="sm" onClick={() => setOwn({ ...own, dropped: own.dropped.filter((item) => item !== key) })}>
                  {t.own.restore}: {t.externals[key]}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="text-body-sm text-fg-muted">
        {t.notOffer} {priceNote}
      </p>
      <AddToBrief locale={locale} tool="total_cost" facts={totalCostFacts(result)} label={t.brief} />
    </div>
  );
}

function Split({ name, value }: { name: string; value: string }) {
  return (
    <div className="flex flex-wrap justify-between gap-2">
      <dt>{name}</dt>
      <dd className="font-semibold text-fg">{value}</dd>
    </div>
  );
}

/** What is in the price and what is not, from the published description. Without the lists only the way to it is shown. */
function Contents({ contents, name, texts: t }: { contents: CostContents; name: string; texts: TotalCostTexts["contents"] }) {
  const more = (
    <Link href={contents.href} className="link inline-flex min-h-6 items-center" aria-label={`${t.more}: ${name}`}>
      {t.more}
    </Link>
  );
  if (!contents.included) return <p>{more}</p>;
  return (
    <details data-testid="total-cost-contents">
      <summary className="link min-h-6 cursor-pointer">{t.title.replace("{item}", name)}</summary>
      <div className="mt-3 grid gap-4 sm:grid-cols-2">
        {(
          [
            [t.included, contents.included],
            [t.excluded, contents.excluded ?? []],
          ] as const
        ).map(([title, items]) => (
          <div key={title} className="min-w-0">
            <p className="font-semibold text-fg">{title}</p>
            <ul className="mt-1 grid list-disc gap-1 pl-5 text-fg-secondary">
              {items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="mt-3">{more}</p>
    </details>
  );
}

function Line({
  line,
  name,
  contents,
  texts: t,
  money,
  initial,
  onAmount,
  onDrop,
}: {
  line: CostLine;
  name: string;
  contents?: CostContents;
  texts: TotalCostTexts;
  money: (value: number) => string;
  initial?: number;
  onAmount: (value: number | null) => void;
  onDrop?: () => void;
}) {
  const [text, setText] = useState(initial === undefined ? "" : String(initial));
  const [invalid, setInvalid] = useState(false);
  const from = line.amount?.bound === "from" ? `${t.result.from} ` : "";
  const inputId = `own-${line.id.replace(/[^a-z_]/g, "-")}`;
  // The field stays in place after an amount is typed, so the keyboard focus is not lost.
  const editable = line.amount === null || line.amount.origin === "own";

  function change(value: string) {
    setText(value);
    const parsed = parseOwnAmount(value);
    setInvalid(!parsed.ok);
    onAmount(parsed.ok ? parsed.value : null);
  }

  return (
    <li className="grid gap-3 bg-surface-1 px-4 py-3 text-body-sm" data-line={line.id} data-need={line.need} data-origin={line.amount?.origin ?? "unknown"}>
      <div className="grid gap-1 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-4">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="font-semibold text-fg">{name}</span>
            <span className="badge">{t.needs[line.need]}</span>
          </p>
          <p className="text-fg-muted">
            {t.charges[line.charge]}, {t.payees[line.payee]}
          </p>
        </div>
        <div className="sm:text-right">
          {line.amount && line.total !== null ? (
            <>
              <p className="font-semibold text-fg">
                {from}
                {money(line.amount.value)}
                <span className="font-normal text-fg-muted"> ({t.origins[line.amount.origin]})</span>
              </p>
              {line.charge !== "one_time" && (
                <p className="text-fg-muted">
                  {t.overPeriod}: {from}
                  {money(line.total)}
                </p>
              )}
            </>
          ) : (
            <p className="font-semibold text-fg">{t.unknown}</p>
          )}
        </div>
      </div>
      {contents && <Contents contents={contents} name={name} texts={t.contents} />}
      {editable && (
        <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
          <div className="min-w-0 grow sm:max-w-sm">
            <label htmlFor={inputId} className="text-fg-secondary">
              {t.own.label.replace("{item}", name).replace("{charge}", t.own.charge[line.charge])}
            </label>
            <input
              id={inputId}
              inputMode="decimal"
              autoComplete="off"
              className="field mt-1"
              value={text}
              aria-invalid={invalid || undefined}
              aria-describedby={invalid ? `${inputId}-error` : undefined}
              onChange={(event) => change(event.target.value)}
            />
            {invalid && (
              <p id={`${inputId}-error`} className="field-error" role="alert">
                {t.own.invalid}
              </p>
            )}
          </div>
          {onDrop && (
            <Button variant="ghost" size="sm" onClick={onDrop} aria-label={`${t.own.drop}: ${name}`}>
              {t.own.drop}
            </Button>
          )}
        </div>
      )}
    </li>
  );
}
