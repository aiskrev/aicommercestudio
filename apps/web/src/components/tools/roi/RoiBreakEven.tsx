import { formatEur, formatNumber } from "@/components/tools/roi/format";
import { fill } from "@/components/tools/team/TeamControls";
import { Alert } from "@/components/ui/primitives";
import type { Locale } from "@/i18n/config";
import { roiCompareTexts } from "@/i18n/roi-compare";
import { ROI_BOUNDS, type RoiInputs } from "@/lib/roi";
import { breakEvenVolume } from "@/lib/roi-compare";

/** The smallest volume that pays back. `volume` is null until the visitor has entered a valid one; the threshold does not need it. */
export function RoiBreakEven({ inputs, volume, locale }: { inputs: RoiInputs; volume: number | null; locale: Locale }) {
  const t = roiCompareTexts[locale].breakEven;
  const found = breakEvenVolume(inputs);
  const months = inputs.horizon;
  const count = (value: number) => formatNumber(value, locale, 0);
  // Cents matter here: the check shows what one task fewer changes.
  const exact = (value: number) => formatEur(value, locale, 2);
  return (
    <section aria-labelledby="roi-break-even-title" className="panel grid gap-4 p-5 sm:p-7" data-testid="roi-break-even">
      <div>
        <h2 id="roi-break-even-title" className="t-h3-lg">
          {t.title}
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-fg-muted">{t.lead}</p>
      </div>
      {found.volume === null ? (
        <Alert tone="warning">{fill(t.reasons[found.reason!], { max: count(ROI_BOUNDS.volume.max), months })}</Alert>
      ) : (
        <>
          <div>
            <p className="font-display text-3xl font-bold tracking-[-0.03em] text-fg" data-testid="roi-break-even-volume">
              {fill(t.volume, { volume: count(found.volume) })}
            </p>
            <p className="mt-1 text-sm text-fg-muted">{fill(t.period, { total: count(found.volume * months), months })}</p>
          </div>
          <p className="text-fg-secondary" data-testid="roi-break-even-position">
            {volume === null
              ? t.noVolume
              : fill(volume > found.volume ? t.above : volume < found.volume ? t.below : t.exact, { entered: count(volume), difference: count(Math.abs(volume - found.volume)) })}
          </p>
          <div className="grid gap-2 border-t border-line-subtle pt-4 text-sm leading-relaxed text-fg-muted">
            <h3 className="t-label">{t.formulaTitle}</h3>
            <p className="font-mono text-fg-secondary [overflow-wrap:anywhere]" data-testid="roi-break-even-formula">
              {fill(t.formula, {
                investment: exact(inputs.implementationCost),
                months,
                running: exact(inputs.runCost + inputs.maintenanceCost),
                saving: formatEur(found.savingPerTask, locale, 2, 4),
                exact: formatNumber(found.neededPerMonth / found.savingPerTask, locale, 2),
                volume: count(found.volume),
              })}
            </p>
            <p>{t.formulaKeys}</p>
            <p data-testid="roi-break-even-check">
              {fill(t.check, { volume: count(found.volume), months, net: exact(found.netAtVolume!), before: count(found.volume - 1), netBefore: exact(found.netBelowVolume!) })}
            </p>
          </div>
        </>
      )}
      <div className="grid gap-1 text-xs leading-relaxed text-fg-subtle">
        <p>{fill(t.share, { share: formatNumber(inputs.realization, locale) })}</p>
        <p>{t.constant}</p>
      </div>
    </section>
  );
}
