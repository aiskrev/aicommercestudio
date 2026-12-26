import { type ReactNode, useState } from "react";
import { View } from "react-native";

import { fill } from "@/core/content";
import { type RoiInputs, type RoiScenario, applyScenario } from "@/core/generated/roi";
import { ROI_MODEL_VERSION, SCENARIO_KEYS, type ScenarioResults, breakEvenText, metricRows, workedLines } from "@/features/roi/model";
import { formatEur } from "@/lib/format";
import { useApp } from "@/ui/app-context";
import { LineChart, StackedBars } from "@/ui/charts";
import { Bullets, Card, Disclosure, KeyValue, Notice, Segments, Txt } from "@/ui/kit";

const HEADLINE = ["netMonthly", "payback", "roi"];

/** Everything calculated from one set of inputs. The key numbers come before any detail. */
export function RoiResultView({ inputs, results, modelVersion, action }: { inputs: RoiInputs; results: ScenarioResults; modelVersion: string; action?: ReactNode }) {
  const { c, t, locale } = useApp();
  const roi = c.roi;
  const [scenario, setScenario] = useState<RoiScenario>("base");
  const result = results[scenario];
  const rows = metricRows(roi, result, locale);
  const money = (value: number) => formatEur(value, locale);
  const end = result.cumulative.length - 1;
  // Calculated with the current formulas, so it is not shown next to a result of an older model.
  const breakEven = modelVersion === ROI_MODEL_VERSION ? breakEvenText(t.roi, applyScenario(inputs, scenario), locale) : null;
  return (
    <View style={{ gap: 16 }} testID="roi-result">
      <Segments label={roi.charts.scenarioTitle} options={SCENARIO_KEYS.map((key) => ({ value: key, title: roi.scenarios[key].title }))} value={scenario} onChange={setScenario} testID="scenario" />
      <Txt v="small" tone="muted">{roi.scenarios[scenario].text}</Txt>

      <Card testID="roi-headline">
        {rows.filter((row) => HEADLINE.includes(row.key)).map((row) => (
          <View key={row.key} accessible accessibilityLabel={`${row.label}: ${row.value}`}>
            <Txt v="small" tone="muted">{row.label}</Txt>
            <Txt v={row.key === "netMonthly" ? "number" : "subheading"} tone={row.negative ? "danger" : "text"} accessibilityRole="text">{row.value}</Txt>
          </View>
        ))}
      </Card>
      {result.netMonthly < 0 ? <Notice tone="warning">{t.roi.negative}</Notice> : null}
      <Notice>{result.hoursReleased < 0 ? roi.result.negativeNote : fill(roi.result.capacityNote, { share: inputs.realization })}</Notice>

      <Card>{rows.filter((row) => !HEADLINE.includes(row.key)).map((row) => <KeyValue key={row.key} label={row.label} value={row.value} negative={row.negative} />)}</Card>
      {breakEven ? (
        <Card testID="roi-break-even">
          <Txt v="subheading">{t.roi.breakEven}</Txt>
          {breakEven.value ? <Txt v="number">{breakEven.value}</Txt> : null}
          <Txt v="small" tone="muted">{breakEven.text}</Txt>
        </Card>
      ) : null}
      {action}

      <Card>
        <Txt v="subheading">{roi.charts.costTitle}</Txt>
        <StackedBars
          summary={fill(t.roi.chartCost, { now: money(result.currentCost), after: money(result.futureCost) })}
          rows={[
            { label: roi.charts.costNow, total: money(result.currentCost), parts: [{ label: roi.charts.labour, value: result.currentCost, text: money(result.currentCost) }] },
            {
              label: roi.charts.costAfter,
              total: money(result.futureCost),
              parts: [
                { label: roi.charts.labour, value: result.futureCost - result.runningCosts, text: money(result.futureCost - result.runningCosts) },
                { label: roi.charts.running, value: result.runCost, text: money(result.runCost) },
                { label: roi.charts.maintenance, value: result.maintenanceCost, text: money(result.maintenanceCost) },
              ],
            },
          ]}
        />
      </Card>
      <Card>
        <Txt v="subheading">{roi.charts.cumulativeTitle}</Txt>
        <LineChart
          values={result.cumulative}
          zero={money(0)}
          summary={fill(t.roi.chartCumulative, { start: money(result.cumulative[0]), n: end, end: money(result.cumulative[end]) })}
          startLabel={`${fill(roi.charts.month, { n: 0 })}: ${money(result.cumulative[0])}`}
          endLabel={`${fill(roi.charts.month, { n: end })}: ${money(result.cumulative[end])}`}
        />
      </Card>
      <Disclosure title={t.common.table}>{result.cumulative.map((value, i) => <KeyValue key={i} label={fill(roi.charts.month, { n: i })} value={money(value)} negative={value < 0} />)}</Disclosure>

      <Card>
        <Txt v="subheading">{roi.charts.scenarioTitle}</Txt>
        {rows.filter((row) => ["netMonthly", "payback", "roi", "net12"].includes(row.key)).map((row) => (
          <View key={row.key} style={{ gap: 2 }}>
            <Txt v="label">{row.label}</Txt>
            {SCENARIO_KEYS.map((key) => {
              const cell = metricRows(roi, results[key], locale).find((r) => r.key === row.key)!;
              return <KeyValue key={key} label={roi.scenarios[key].title} value={cell.value} negative={cell.negative} />;
            })}
          </View>
        ))}
      </Card>
      <Disclosure title={roi.worked.title}><Bullets items={workedLines(roi, inputs, results.base, locale)} /></Disclosure>
      <Disclosure title={roi.methodologyTitle}><Bullets items={roi.formulas} /></Disclosure>
      <Txt v="small" tone="muted">{roi.disclaimer}</Txt>
      <Txt v="small" tone="muted">{fill(roi.version, { version: modelVersion })}</Txt>
    </View>
  );
}
