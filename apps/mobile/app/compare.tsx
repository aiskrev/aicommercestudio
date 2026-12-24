import { Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { fill } from "@/core/content";
import { type RoiScenario, SCENARIO_KEYS } from "@/core/generated/roi";
import type { Project } from "@/data/projects";
import { type CompareRow, compareRoi } from "@/features/roi/compare";
import { paybackText, savedRoi } from "@/features/roi/model";
import { formatEur, formatNumber } from "@/lib/format";
import { useApp } from "@/ui/app-context";
import { Button, Card, Disclosure, Empty, Field, KeyValue, LinkRow, Notice, Screen, Segments, Txt } from "@/ui/kit";
import { Sheet } from "@/ui/Sheet";

export default function Compare() {
  const { store, t, c, locale } = useApp();
  const params = useLocalSearchParams<{ a?: string; b?: string }>();
  const [ids, setIds] = useState<[string | undefined, string | undefined]>([params.a, params.b]);
  const [picking, setPicking] = useState<0 | 1 | null>(null);
  const [query, setQuery] = useState("");
  const [scenario, setScenario] = useState<RoiScenario>("base");
  const [align, setAlign] = useState(false);
  const x = t.compare;
  const r = c.roi.result;

  const pair = ids.map((id) => {
    const project = id ? store.get(id) : null;
    const saved = project ? savedRoi(store.records(project.id).roi) : null;
    return project && saved ? { project, saved } : null;
  });
  const [first, second] = pair;
  const same = Boolean(first && second && first.project.id === second.project.id);
  const horizon = first && second ? Math.min(first.saved.inputs.horizon, second.saved.inputs.horizon) : 0;
  const result = first && second && !same ? compareRoi(first.saved, second.saved, scenario, align ? horizon : undefined) : null;
  /** Without the project already chosen on the other side: comparing it with itself says nothing. */
  const candidates = (): Project[] => (picking === null ? [] : [...store.list({ query }), ...store.list({ query, archived: true })].filter((p) => p.id !== ids[picking === 0 ? 1 : 0] && savedRoi(store.records(p.id).roi)).slice(0, 30));

  const label = (row: CompareRow): string => {
    if (row.key === "roiPercent") return fill(r.roi, { months: result!.samePeriod ? result!.a.horizon : "…" });
    if (row.key === "netHorizon") return fill(r.netHorizon, { months: result!.samePeriod ? result!.a.horizon : "…" });
    return row.key === "paybackMonths" ? r.payback : r[row.key];
  };
  const value = (row: CompareRow, side: "a" | "b"): string => {
    const v = row[side];
    if (row.key === "paybackMonths") return paybackText(c.roi, result![side], locale);
    if (v === null) return r.roiUndefined;
    if (row.key === "roiPercent") return `${formatNumber(v, locale, 0)}%`;
    return row.key === "hoursReleased" ? fill(r.hoursUnit, { hours: formatNumber(v, locale) }) : formatEur(v, locale);
  };
  /** The difference between the two numbers as printed, so the three lines always add up. */
  const difference = (row: CompareRow): string => {
    if (!row.comparable) return x.notComparable;
    if (row.a === null || row.b === null) return "–";
    const digits = row.key === "paybackMonths" || row.key === "hoursReleased" ? 1 : 0;
    const delta = Number((Number(row.b.toFixed(digits)) - Number(row.a.toFixed(digits))).toFixed(digits));
    const sign = delta > 0 ? "+" : "";
    if (row.key === "paybackMonths") return sign + fill(r.paybackValue, { months: formatNumber(delta, locale) });
    if (row.key === "roiPercent") return `${sign}${formatNumber(delta, locale, 0)}%`;
    return sign + (row.key === "hoursReleased" ? fill(r.hoursUnit, { hours: formatNumber(delta, locale) }) : formatEur(delta, locale));
  };

  return (
    <Screen testID="compare">
      <Stack.Screen options={{ title: x.title }} />
      <Txt tone="muted">{x.pick}</Txt>
      {([0, 1] as const).map((i) => <LinkRow key={i} title={i === 0 ? x.first : x.second} badge={pair[i]?.project.name ?? t.common.choose} onPress={() => { setQuery(""); setPicking(i); }} testID={`compare-pick-${i}`} />)}
      {first && second && !same ? <Button kind="plain" icon="swap" title={x.swap} onPress={() => setIds([ids[1], ids[0]])} /> : null}
      {same ? <Notice tone="warning">{x.same}</Notice> : null}

      {result && first && second ? (
        <View style={{ gap: 16 }} testID="compare-result">
          <Segments label={x.scenario} value={scenario} onChange={setScenario} options={SCENARIO_KEYS.map((key) => ({ value: key, title: c.roi.scenarios[key].title }))} />
          {!result.sameModel ? <Notice tone="warning">{fill(x.models, { a: first.saved.modelVersion, b: second.saved.modelVersion })}</Notice> : null}
          {align ? (
            <Notice action={<Button kind="plain" title={x.ownPeriods} onPress={() => setAlign(false)} />}>{fill(x.aligned, { n: horizon })}</Notice>
          ) : !result.samePeriod ? (
            <Notice tone="warning" action={result.canAlign ? <Button kind="plain" title={fill(x.align, { n: horizon })} onPress={() => setAlign(true)} testID="compare-align" /> : undefined}>{fill(x.periods, { a: result.a.horizon, b: result.b.horizon })}</Notice>
          ) : null}
          {result.rows.map((row) => (
            <Card key={row.key} style={{ gap: 4 }}>
              <Txt v="label">{label(row)}</Txt>
              <KeyValue label={first.project.name} value={value(row, "a")} negative={(row.a ?? 0) < 0} />
              <KeyValue label={second.project.name} value={value(row, "b")} negative={(row.b ?? 0) < 0} />
              <KeyValue label={x.difference} value={difference(row)} strong={row.comparable} />
            </Card>
          ))}
          {result.inputs.length === 0 ? <Txt tone="muted">{x.sameInputs}</Txt> : (
            <Disclosure title={x.inputs}>
              {result.inputs.map(({ field, a, b }) => <KeyValue key={field} label={`${c.roi.fields[field].label}, ${c.roi.fields[field].unit}`} value={`${formatNumber(a, locale, 2)} → ${formatNumber(b, locale, 2)}`} />)}
            </Disclosure>
          )}
          <Txt v="small" tone="muted">{c.roi.disclaimer}</Txt>
        </View>
      ) : null}

      <Sheet title={picking === 0 ? x.first : x.second} open={picking !== null} onClose={() => setPicking(null)}>
        <Field label={t.projects.search} value={query} onChangeText={setQuery} autoCorrect={false} />
        {candidates().map((p) => <LinkRow key={p.id} title={p.name} text={t.kinds[p.kind].title} testID="compare-candidate" onPress={() => { setIds(picking === 0 ? [p.id, ids[1]] : [ids[0], p.id]); setAlign(false); setPicking(null); }} />)}
        {picking !== null && candidates().length === 0 ? <Empty title={x.none} /> : null}
      </Sheet>
    </Screen>
  );
}
