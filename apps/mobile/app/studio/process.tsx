import { Stack } from "expo-router";

import { useApp } from "@/ui/app-context";
import { Bullets, Card, Screen, Txt } from "@/ui/kit";

export default function Process() {
  const { t, c } = useApp();
  return (
    <Screen testID="process">
      <Stack.Screen options={{ title: t.studio.process }} />
      <Txt v="title">{c.process.title}</Txt>
      <Txt tone="muted">{c.process.lead}</Txt>
      {c.process.steps.map((step, i) => (
        <Card key={step.title}>
          <Txt v="subheading">{`${i + 1}. ${step.title}`}</Txt>
          <Txt tone="secondary">{step.summary}</Txt>
          <Bullets items={step.details} />
          <Txt v="label">{step.outcome}</Txt>
        </Card>
      ))}
    </Screen>
  );
}
