import { Button, cx } from "@/components/ui/primitives";
import type { SiteContent } from "@/content";
import type { ConfiguratorReview, DriverEffect, FeatureKey, OperationKey, ReviewBand, ReviewExplanation as Explanation, ReviewScope } from "@/lib/configurator";

type Texts = SiteContent["configurator"];

/** The words behind the keys of a review: scope conditions, features and care options, as the form names them. */
export function conditionLabel(t: Texts, key: string): string {
  if (key.startsWith("feature:")) return t.questions.features.options[key.slice(8) as FeatureKey] ?? key;
  if (key.startsWith("operation:")) return t.questions.operations.options[key.slice(10) as OperationKey] ?? key;
  return t.explain.drivers.labels[key] ?? t.review.unpricedLabels[key] ?? key;
}

/** "от 1 350 € на месец": a starting price always keeps its "from". */
export function startingPrice(t: Texts, money: (value: number) => string, band: Pick<ReviewBand, "from" | "unit">): string {
  return `${t.review.from} ${money(band.from)}${band.unit === "month" ? ` ${t.review.perMonth}` : ""}`;
}

/** Order of the effects in the list: what sets the price first, what changes nothing last. */
const EFFECT_ORDER: DriverEffect[] = ["published", "package", "assessment", "shared", "included", "third_party"];

/**
 * Why this package, what its price depends on and what is still open. Everything comes from the server's rules
 * (apps/api/app/configurator/explain.py); this component only finds the words.
 */
export function ReviewExplanation({
  texts: t,
  explanation,
  review,
  itemName,
  money,
}: {
  texts: Texts;
  explanation: Explanation;
  review: ConfiguratorReview;
  itemName: (kind: string, key: string) => string;
  money: (value: number) => string;
}) {
  const x = t.explain;
  const lineOf = (key: string | null) => review.items.find((item) => item.key === key);
  const effectText = (effect: DriverEffect, key: string | null) => {
    const line = lineOf(key);
    const name = line ? itemName(line.kind, line.key) : (key ?? "");
    return x.drivers.effects[effect].replace("{item}", name).replace("{price}", line?.band ? startingPrice(t, money, line.band) : t.review.requiresAssessment);
  };
  const why = (key: string) => (key.startsWith("feature:") ? x.why.feature.replace("{feature}", conditionLabel(t, key)) : (x.why.labels[key] ?? key));
  const drivers = [...explanation.drivers].sort((a, b) => EFFECT_ORDER.indexOf(a.effect) - EFFECT_ORDER.indexOf(b.effect));

  return (
    <div className="grid gap-8" data-testid="review-explanation">
      <section className="grid gap-2" data-testid="explain-why">
        <h3 className="t-h3">{x.why.title}</h3>
        <p className="text-body-sm text-fg-muted">{x.why.lead}</p>
        <ul className="grid list-disc gap-1 pl-5 text-body-sm text-fg-secondary">
          {explanation.why.map((key) => (
            <li key={key} data-key={key}>
              {why(key)}
            </li>
          ))}
        </ul>
      </section>

      <section className="grid gap-2" data-testid="explain-drivers">
        <h3 className="t-h3">{x.drivers.title}</h3>
        <p className="text-body-sm text-fg-muted">{x.drivers.lead}</p>
        <ul className="divide-y divide-line-subtle rounded-[var(--radius-lg)] border border-line-subtle">
          {drivers.map((driver) => (
            <li key={driver.key} data-key={driver.key} data-effect={driver.effect} className="grid gap-1 bg-surface-1 px-4 py-3 text-body-sm sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-4">
              <p className="font-semibold text-fg">{conditionLabel(t, driver.key)}</p>
              <p className="text-fg-secondary">
                {effectText(driver.effect, driver.item)}
                {driver.switches_package && ` ${x.drivers.switches}`}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section className="grid gap-2" data-testid="explain-open">
        <h3 className="t-h3">{x.open.title}</h3>
        <p className="text-body-sm text-fg-muted">{x.open.lead}</p>
        <ul className="grid list-disc gap-1 pl-5 text-body-sm text-fg-secondary">
          {explanation.open_questions.map((key) => (
            <li key={key} data-key={key}>
              {x.open.labels[key] ?? key}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

const hasUnpricedCare = (unpriced: string[]) => unpriced.some((key) => key.startsWith("operation:") || key === "care_for_application");

type Compared = Pick<ReviewScope, "package" | "unpriced" | "totals" | "added" | "removed"> & { key: "minimal" | "chosen" | "extended"; scope?: ReviewScope };

/** The visitor's choice between a smaller and a larger scope of the same project. Nothing changes until they pick one. */
export function ScopeComparison({
  texts: t,
  explanation,
  review,
  itemName,
  money,
  onChoose,
}: {
  texts: Texts;
  explanation: Explanation;
  review: ConfiguratorReview;
  itemName: (kind: string, key: string) => string;
  money: (value: number) => string;
  onChoose: (scope: ReviewScope) => void;
}) {
  const x = t.explain.scopes;
  const compared = (key: "minimal" | "extended"): Compared[] => explanation.scopes.filter((scope) => scope.key === key).map((scope) => ({ ...scope, scope }));
  const columns: Compared[] = [...compared("minimal"), { key: "chosen", package: review.package, unpriced: review.unpriced, totals: review.totals, added: [], removed: [] }, ...compared("extended")];
  const names = (keys: string[]) => keys.map((key) => conditionLabel(t, key)).join(", ");

  return (
    <section className="grid gap-3" data-testid="scope-comparison">
      <h3 className="t-h3">{x.title}</h3>
      <p className="text-body-sm text-fg-muted">{x.lead}</p>
      <ul className="grid gap-4 lg:grid-cols-3">
        {columns.map(({ key, scope, ...column }) => {
          const same = scope !== undefined && column.added.length === 0 && column.removed.length === 0;
          return (
            <li
              key={key}
              data-scope={key}
              className={cx("flex min-w-0 flex-col gap-3 rounded-[var(--radius-lg)] border p-4 text-body-sm", key === "chosen" ? "border-brand bg-brand/[0.08]" : "border-line-subtle bg-surface-1")}
            >
              <h4 className="font-display text-lg font-semibold text-fg">{x.names[key]}</h4>
              <p className="text-fg-muted">{x.texts[key]}</p>
              <dl className="grid gap-2">
                <div>
                  <dt className="t-label">{x.package}</dt>
                  <dd className="text-fg">{itemName("package", column.package)}</dd>
                </div>
                <div>
                  <dt className="t-label">{x.oneTime}</dt>
                  <dd className="text-fg" data-scope-total="one-time">
                    {column.totals.one_time_from > 0 ? startingPrice(t, money, { from: column.totals.one_time_from, unit: "project" }) : t.review.requiresAssessment}
                    {column.totals.one_time_from > 0 && !column.totals.primary_priced && <span className="block text-fg-muted">{t.review.primaryUnpriced}</span>}
                  </dd>
                </div>
                <div>
                  <dt className="t-label">{x.monthly}</dt>
                  <dd className="text-fg" data-scope-total="monthly">
                    {column.totals.monthly_from > 0 ? startingPrice(t, money, { from: column.totals.monthly_from, unit: "month" }) : hasUnpricedCare(column.unpriced) ? t.review.requiresAssessment : x.noMonthly}
                  </dd>
                </div>
              </dl>
              {column.unpriced.length > 0 && <p className="text-fg-muted">{x.unpriced.replace("{n}", String(column.unpriced.length))}</p>}
              {column.added.length > 0 && (
                <p className="text-fg-secondary">
                  <span className="font-semibold">{x.added}:</span> {names(column.added)}
                </p>
              )}
              {column.removed.length > 0 && (
                <p className="text-fg-secondary">
                  <span className="font-semibold">{x.removed}:</span> {names(column.removed)}
                </p>
              )}
              {same && <p className="text-fg-muted">{x.same}</p>}
              {scope && !same && (
                <Button variant="secondary" size="sm" className="mt-auto self-start" onClick={() => onChoose(scope)} aria-label={`${x.choose}: ${x.names[key]}`}>
                  {x.choose}
                </Button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
