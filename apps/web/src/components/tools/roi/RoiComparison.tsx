"use client";

import { useId, useMemo, useState } from "react";

import { AddToBrief } from "@/components/brief/AddToBrief";
import { formatEur, formatNumber, signed } from "@/components/tools/roi/format";
import { fill } from "@/components/tools/team/TeamControls";
import { Button, cx } from "@/components/ui/primitives";
import type { roiTool } from "@/content/bg/tool-roi";
import type { Locale } from "@/i18n/config";
import { roiCompareTexts } from "@/i18n/roi-compare";
import { comparisonFacts } from "@/lib/project-brief-adapters";
import { parseNumber, ROI_BOUNDS, type RoiDraft, type RoiInputs, validateRoi } from "@/lib/roi";
import { type DifferenceKey, SHARED_FIELDS, VARIANT_FIELDS, VARIANT_KINDS, type VariantField, type VariantKind, type VariantResult, compareVariants } from "@/lib/roi-compare";

type Content = typeof roiTool;
type Row = DifferenceKey | "breakEven";
const ROWS: readonly Row[] = ["hoursReleased", "realizedSavings", "investment", "runningCosts", "netMonthly", "netHorizon", "paybackMonths", "breakEven"];

const valueOf = (row: Row, { result, breakEven }: VariantResult): number | null => (row === "breakEven" ? breakEven.volume : result[row]);

/**
 * A second option next to the calculation above, which is option A. The process, the period and the realisation share
 * exist once, so both sides always stand on the same basis. Option B starts empty: no figure is suggested.
 * It stays closed until the visitor opens it, and nothing of it goes into the address of the page.
 */
export function RoiComparison({ content, inputs, locale }: { content: Content; inputs: RoiInputs | null; locale: Locale }) {
  const t = roiCompareTexts[locale].comparison;
  const id = useId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<RoiDraft>({});
  const [touched, setTouched] = useState<Partial<Record<VariantField, boolean>>>({});
  const [copied, setCopied] = useState(false);
  const [kinds, setKinds] = useState<{ a?: VariantKind; b?: VariantKind }>({});

  const checked = useMemo(
    () => (inputs ? validateRoi({ ...draft, ...Object.fromEntries(SHARED_FIELDS.map((field) => [field, String(inputs[field])])) }) : null),
    [inputs, draft],
  );
  const comparison = useMemo(() => (inputs && checked?.inputs ? compareVariants(inputs, inputs, checked.inputs) : null), [inputs, checked]);
  if (!inputs && !open) return null;

  function copyFromA() {
    if (!inputs) return;
    // The Bulgarian comma only where it reads back as the same number ("1,125" would be a thousand).
    const text = (value: number) => {
      const local = locale === "bg" ? String(value).replace(".", ",") : String(value);
      return parseNumber(local) === value ? local : String(value);
    };
    setDraft(Object.fromEntries(VARIANT_FIELDS.map((field) => [field, text(inputs[field])])));
    setCopied(true);
  }

  const kindSelect = (side: "a" | "b") => (
    <div>
      <label htmlFor={`${id}-kind-${side}`} className="field-label">
        {fill(t.kind, { variant: t[side] })}
      </label>
      <select
        id={`${id}-kind-${side}`}
        className="field"
        value={kinds[side] ?? ""}
        onChange={(event) => setKinds((current) => ({ ...current, [side]: (event.target.value || undefined) as VariantKind | undefined }))}
      >
        <option value="">{t.kindNone}</option>
        {VARIANT_KINDS.map((kind) => (
          <option key={kind} value={kind}>
            {t.kinds[kind]}
          </option>
        ))}
      </select>
    </div>
  );

  const field = (key: VariantField) => {
    const f = content.fields[key];
    const code = checked?.errors[key];
    const { min, max } = ROI_BOUNDS[key];
    const error =
      !code || code === "required" || !touched[key]
        ? undefined
        : code === "range"
          ? fill(content.errors.range, { min: formatNumber(min, locale, 2), max: formatNumber(max, locale, 2) })
          : content.errors[code];
    const inputId = `${id}-${key}`;
    return (
      <div key={key}>
        <label htmlFor={inputId} className="field-label">
          {f.label}
        </label>
        <div className="relative">
          <input
            id={inputId}
            inputMode="decimal"
            autoComplete="off"
            className="field pr-16"
            value={draft[key] ?? ""}
            aria-invalid={error ? true : undefined}
            aria-describedby={`${inputId}-help`}
            onChange={(event) => {
              setCopied(false);
              setDraft((current) => ({ ...current, [key]: event.target.value }));
            }}
            onBlur={() => setTouched((current) => ({ ...current, [key]: true }))}
          />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-fg-subtle" aria-hidden="true">
            {f.unit}
          </span>
        </div>
        <p id={`${inputId}-help`} className={error ? "field-error" : "field-hint"}>
          {error ?? f.hint}
        </p>
      </div>
    );
  };

  return (
    <section aria-labelledby={`${id}-title`} className="panel grid gap-6 p-5 sm:p-7 [&>*]:min-w-0" data-testid="roi-comparison">
      <div>
        <h2 id={`${id}-title`} className="t-h3-lg">
          {t.title}
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-fg-muted">{t.lead}</p>
        <Button variant="secondary" size="sm" className="mt-4 print:hidden" aria-expanded={open} aria-controls={`${id}-body`} onClick={() => setOpen(!open)}>
          {open ? t.close : t.open}
        </Button>
      </div>
      <div id={`${id}-body`} hidden={!open} className={cx(open && "grid gap-6 [&>*]:min-w-0")}>
        {open && !inputs && <p className="text-fg-muted">{t.needsA}</p>}
        {open && inputs && (
          <>
            <div>
              <h3 className="t-label">{t.shared}</h3>
              <dl className="mt-3 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                {SHARED_FIELDS.map((key) => (
                  <div key={key} className="flex flex-wrap justify-between gap-x-3">
                    <dt className="text-fg-muted">{content.fields[key].label}</dt>
                    <dd className="font-mono text-fg">
                      {formatNumber(inputs[key], locale, 2)} {content.fields[key].unit}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              {kindSelect("a")}
              {kindSelect("b")}
            </div>
            <fieldset className="grid gap-5">
              <legend className="mb-1">
                <span className="t-h3 block">{t.fieldsB}</span>
                <span className="mt-1 block text-sm text-fg-muted">{t.fieldsBText}</span>
              </legend>
              <div>
                <Button variant="secondary" size="sm" className="h-auto whitespace-normal py-2 text-left" onClick={copyFromA}>
                  {t.copy}
                </Button>
                <p role="status" className="mt-2 text-sm text-fg-muted empty:hidden">
                  {copied ? t.copied : ""}
                </p>
              </div>
              <div className="grid gap-5 sm:grid-cols-2">{VARIANT_FIELDS.map(field)}</div>
            </fieldset>
            <div aria-live="polite">{!comparison && <p className="text-sm text-fg-muted">{t.missing}</p>}</div>
            {comparison && <ComparisonResult comparison={comparison} months={inputs.horizon} kinds={kinds} locale={locale} />}
            {comparison && <AddToBrief locale={locale} tool="roi_comparison" facts={comparisonFacts(inputs, kinds, comparison)} />}
          </>
        )}
      </div>
    </section>
  );
}

function ComparisonResult({
  comparison,
  months,
  kinds,
  locale,
}: {
  comparison: ReturnType<typeof compareVariants>;
  months: number;
  kinds: { a?: VariantKind; b?: VariantKind };
  locale: Locale;
}) {
  const t = roiCompareTexts[locale].comparison;
  const id = useId();
  const { a, b, outcome, difference } = comparison;

  /** Whole euros like the calculator, but a row with cents shows them everywhere, so that A, B and the difference add up. */
  const cents = (row: Row) => ([valueOf(row, a), valueOf(row, b)].some((value) => value !== null && Math.abs(value - Math.round(value)) >= 0.005) ? 2 : 0);
  const isMoney = (row: Row) => !["hoursReleased", "paybackMonths", "breakEven"].includes(row);
  const format = (row: Row, value: number): string => {
    if (row === "hoursReleased") return fill(t.hours, { n: formatNumber(value, locale) });
    if (row === "paybackMonths") return fill(t.months, { n: formatNumber(value, locale) });
    if (row === "breakEven") return fill(t.tasks, { n: formatNumber(value, locale, 0) });
    return formatEur(value, locale, cents(row));
  };
  const differenceOf = (row: Row): number | null => {
    if (row !== "breakEven") return difference[row];
    return a.breakEven.volume === null || b.breakEven.volume === null ? null : b.breakEven.volume - a.breakEven.volume;
  };
  const cell = (row: Row, value: number | null) => (value === null ? t.none : format(row, value));
  const change = (row: Row) => {
    const value = differenceOf(row);
    return value === null ? "–" : signed(value, (absolute) => format(row, absolute), isMoney(row) ? cents(row) : row === "breakEven" ? 0 : 1);
  };

  const isAi = (side: "a" | "b") => kinds[side] === "ai_review";
  const isPlain = (side: "a" | "b") => kinds[side] === "rules" || kinds[side] === "integration";
  const plainIsEnough =
    ((outcome === "a" || outcome === "equal") && isPlain("a") && isAi("b")) || ((outcome === "b" || outcome === "equal") && isPlain("b") && isAi("a"));
  const gap = formatEur(Math.abs(difference.netHorizon ?? 0), locale, cents("netHorizon"));

  return (
    <div className="grid gap-4" data-testid="roi-comparison-result" data-outcome={outcome}>
      <h3 id={`${id}-table`} className="t-h3">
        {fill(t.tableTitle, { months })}
      </h3>
      {/* The outcome is announced; the table is read on demand. */}
      <p role="status" className="font-semibold text-fg" data-testid="roi-comparison-outcome">
        {fill(t.outcome[outcome], { gap, months })} {plainIsEnough && t.withoutAi}
      </p>
      <div role="region" aria-labelledby={`${id}-table`} tabIndex={0} className="overflow-x-auto">
        <table className="w-full min-w-[30rem] text-sm">
          <thead>
            <tr className="border-b border-line-default text-left">
              <th scope="col" className="py-2 pr-3 font-semibold text-fg-muted">
                {t.metric}
              </th>
              {(["a", "b"] as const).map((side) => (
                <th key={side} scope="col" className="px-3 py-2 text-right font-semibold text-fg">
                  {t[side]}
                  {kinds[side] && <span className="block text-xs font-normal text-fg-muted">{t.kinds[kinds[side]]}</span>}
                </th>
              ))}
              <th scope="col" className="py-2 pl-3 text-right font-semibold text-fg-muted">
                {t.difference}
              </th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map((row) => (
              <tr key={row} data-row={row} className="border-b border-line-subtle">
                <th scope="row" className="py-2.5 pr-3 text-left font-normal text-fg-secondary">
                  {fill(t.rows[row], { months })}
                </th>
                <td className="px-3 py-2.5 text-right font-mono text-fg">{cell(row, valueOf(row, a))}</td>
                <td className="px-3 py-2.5 text-right font-mono text-fg">{cell(row, valueOf(row, b))}</td>
                <td className="py-2.5 pl-3 text-right font-mono text-fg-secondary">{change(row)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="grid gap-1 text-xs leading-relaxed text-fg-subtle">
        <p>{t.capacity}</p>
        <p>{t.estimate}</p>
      </div>
    </div>
  );
}
