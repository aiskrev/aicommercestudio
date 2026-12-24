import { useState } from "react";
import { View } from "react-native";
import Svg, { Circle, Line, Path, Rect } from "react-native-svg";

import { useApp } from "@/ui/app-context";
import { Txt, styles } from "@/ui/kit";
import { space } from "@/ui/theme";

/** Categorical steps checked for colour blindness and contrast on the card surface of each theme. */
export const useSeries = () => (useApp().isDark ? ["#3987e5", "#d95926", "#199e70"] : ["#2a78d6", "#eb6834", "#1baf7a"]);

export interface BarPart { label: string; value: number; text: string }
export interface BarRow { label: string; total: string; parts: BarPart[] }

/** Stacked horizontal bars from one baseline. The legend lists every value, so nothing depends on colour. */
export function StackedBars({ rows, summary }: { rows: BarRow[]; summary: string }) {
  const series = useSeries();
  const max = Math.max(1, ...rows.map((r) => r.parts.reduce((sum, p) => sum + Math.max(0, p.value), 0)));
  return (
    <View style={{ gap: space.m }}>
      <View accessible accessibilityRole="image" accessibilityLabel={summary} style={{ gap: space.m }}>
        {rows.map((row) => (
          <View key={row.label} style={{ gap: space.xs }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Txt v="small">{row.label}</Txt>
              <Txt v="label" style={styles.tabular}>{row.total}</Txt>
            </View>
            <View style={{ flexDirection: "row", height: 20, gap: 2 }}>
              {row.parts.map((part, i) =>
                part.value > 0 ? <View key={part.label} style={{ flexGrow: part.value / max, flexBasis: 0, backgroundColor: series[i], borderTopRightRadius: isLast(row.parts, i) ? 4 : 0, borderBottomRightRadius: isLast(row.parts, i) ? 4 : 0 }} /> : null,
              )}
              <View style={{ flexGrow: Math.max(0, 1 - row.parts.reduce((sum, p) => sum + Math.max(0, p.value), 0) / max), flexBasis: 0 }} />
            </View>
          </View>
        ))}
      </View>
      {rows[rows.length - 1].parts.map((part, i) => (
        <View key={part.label} style={[styles.inline, { alignItems: "center" }]} accessible accessibilityLabel={`${part.label}: ${rows.map((r) => `${r.label} ${r.parts[i]?.text ?? "0"}`).join(", ")}`}>
          <View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: series[i] }} />
          <Txt v="small" tone="secondary" style={styles.grow}>{part.label}</Txt>
          <Txt v="small" style={styles.tabular}>{rows.map((r) => r.parts[i]?.text ?? "–").join(" → ")}</Txt>
        </View>
      ))}
    </View>
  );
}
const isLast = (parts: BarPart[], i: number) => parts.slice(i + 1).every((p) => p.value <= 0);

/** One line over time with a zero line. Start, zero and end are labelled; the full table is next to it. */
export function LineChart({ values, summary, zero, startLabel, endLabel }: { values: number[]; summary: string; zero: string; startLabel: string; endLabel: string }) {
  const { colors } = useApp();
  const [color] = useSeries();
  const [width, setWidth] = useState(0);
  const height = 150;
  const pad = 8;
  const min = Math.min(0, ...values);
  const span = Math.max(0, ...values) - min || 1;
  const x = (i: number) => pad + (i / Math.max(1, values.length - 1)) * (width - 2 * pad);
  const y = (v: number) => pad + (1 - (v - min) / span) * (height - 2 * pad);
  const last = values.length - 1;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={summary} style={{ gap: space.xs }}>
      <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={{ height }}>
        {width > 0 ? (
          <Svg width={width} height={height}>
            <Line x1={pad} x2={width - pad} y1={y(0)} y2={y(0)} stroke={colors.fieldLine} strokeWidth={1} />
            <Path d={values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("")} stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" fill="none" />
            {[0, last].map((i) => <Circle key={i} cx={x(i)} cy={y(values[i])} r={5} fill={color} stroke={colors.card} strokeWidth={2} />)}
          </Svg>
        ) : null}
        <Txt v="small" tone="muted" style={{ position: "absolute", left: pad, top: Math.min(height - 22, Math.max(0, values[0] < 0 ? y(0) - 22 : y(0) + 2)) }}>{zero}</Txt>
      </View>
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space.m }}>
        <Txt v="small" tone="secondary" style={{ flexShrink: 1 }}>{startLabel}</Txt>
        <Txt v="small" tone="secondary" style={{ flexShrink: 1, textAlign: "right" }}>{endLabel}</Txt>
      </View>
    </View>
  );
}

/** One value on a 0–100 scale. */
export function Meter({ label, value, text }: { label: string; value: number; text?: string }) {
  const { colors } = useApp();
  const shown = text ?? String(value);
  return (
    <View accessible accessibilityLabel={`${label}: ${shown}`} style={{ gap: space.xs }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between", gap: space.m }}>
        <Txt v="small" tone="secondary" style={styles.grow}>{label}</Txt>
        <Txt v="small" style={styles.tabular}>{shown}</Txt>
      </View>
      <Svg width="100%" height={8}>
        <Rect x={0} y={0} width="100%" height={8} rx={4} fill={colors.line} />
        <Rect x={0} y={0} width={`${Math.max(0, Math.min(100, value))}%`} height={8} rx={4} fill={colors.bar} />
      </Svg>
    </View>
  );
}
