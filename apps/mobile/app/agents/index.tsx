import { Stack, useRouter } from "expo-router";
import { useState } from "react";

import { fill } from "@/core/content";
import { LIBRARY, LIBRARY_VERSION, agentText, filterLibrary } from "@/core/generated/agent-library";
import { DEPARTMENTS, type Department } from "@/core/generated/ai-team";
import { texts } from "@/features/solution/model";
import { useApp } from "@/ui/app-context";
import { Button, Empty, Field, LinkRow, Notice, Screen, Segments, Txt } from "@/ui/kit";

const RISKS = ["low", "medium", "high"] as const;

export default function Agents() {
  const { t, c } = useApp();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [department, setDepartment] = useState<Department | "all">("all");
  const [risk, setRisk] = useState<(typeof RISKS)[number] | "all">("all");
  const x = c.library;
  const entries = filterLibrary({ query, department: department === "all" ? undefined : department, risk: risk === "all" ? undefined : risk }, (key) => {
    const text = agentText(texts(c), key);
    return `${text.name} ${text.short} ${text.purpose}`;
  });
  const reset = () => {
    setQuery("");
    setDepartment("all");
    setRisk("all");
  };
  return (
    <Screen testID="agents">
      <Stack.Screen options={{ title: t.tools.items.library.title }} />
      <Txt tone="muted">{x.lead}</Txt>
      <Notice>{x.note}</Notice>
      <Field label={x.filters.search} placeholder={x.filters.searchPlaceholder} value={query} onChangeText={setQuery} autoCorrect={false} testID="agents-search" />
      <Txt v="label">{x.filters.department}</Txt>
      <Segments label={x.filters.department} value={department} onChange={setDepartment} options={[{ value: "all", title: x.filters.all }, ...DEPARTMENTS.filter((d) => d !== "custom").map((d) => ({ value: d, title: c.team.departments.options[d].title }))]} />
      <Txt v="label">{x.filters.risk}</Txt>
      <Segments label={x.filters.risk} value={risk} onChange={setRisk} options={[{ value: "all", title: x.filters.all }, ...RISKS.map((r) => ({ value: r, title: x.risk[r] }))]} />
      <Txt v="small" tone="muted" accessibilityLiveRegion="polite">{fill(x.filters.count, { n: entries.length, total: LIBRARY.length })}</Txt>
      {entries.map((e) => <LinkRow key={e.key} icon="bot" title={agentText(texts(c), e.key).name} badge={`${x.riskLabel}: ${x.risk[e.risk]}`} text={agentText(texts(c), e.key).short} onPress={() => router.push(`/agents/${e.key}`)} testID={`agent-row-${e.key}`} />)}
      {entries.length === 0 ? <Empty title={x.filters.empty} action={<Button kind="secondary" title={x.filters.reset} onPress={reset} />} /> : null}
      <Txt v="small" tone="muted">{LIBRARY_VERSION}</Txt>
    </Screen>
  );
}
