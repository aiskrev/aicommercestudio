import { Stack } from "expo-router";

import { useApp } from "@/ui/app-context";
import { Notice, Screen, Section, Txt } from "@/ui/kit";

/** The website's policy as it was when this version of the app was built. The website copy is the binding one. */
export default function Policy() {
  const { t, c } = useApp();
  return (
    <Screen testID="policy">
      <Stack.Screen options={{ title: c.privacy.title }} />
      <Notice>{`${t.privacy.offlineCopy}: ${c.privacy.updated}`}</Notice>
      <Txt tone="secondary">{c.privacy.intro}</Txt>
      {c.privacy.sections.map((s) => <Section key={s.heading} title={s.heading}>{s.paragraphs.map((p) => <Txt key={p} tone="secondary">{p}</Txt>)}</Section>)}
    </Screen>
  );
}
