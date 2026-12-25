import { Stack } from "expo-router";

import { publicData } from "@/core/content";
import { useApp } from "@/ui/app-context";
import { Card, LinkRow, Screen, Section, Txt } from "@/ui/kit";
import { siteUrl, useExternal } from "@/ui/links";

export default function About() {
  const { t, c, locale } = useApp();
  const external = useExternal();
  const { company } = publicData;
  return (
    <Screen testID="about">
      <Stack.Screen options={{ title: t.studio.about }} />
      <Txt v="title">{c.about.title}</Txt>
      <Section title={c.about.mission.title}>{c.about.mission.paragraphs.map((p) => <Txt key={p} tone="secondary">{p}</Txt>)}</Section>
      {c.about.principles.map((p) => <Card key={p.title}><Txt v="label">{p.title}</Txt><Txt tone="secondary">{p.description}</Txt></Card>)}
      <Section title={c.about.companyTitle}>
        <Card>
          <Txt v="label">{locale === "bg" ? company.legalNameBg : company.legalNameEn}</Txt>
          <Txt tone="secondary">{`${locale === "bg" ? "ЕИК" : "UIC"} ${company.uic}`}</Txt>
          <Txt v="small" tone="muted">{c.about.companyNote}</Txt>
        </Card>
        <LinkRow title={t.studio.website} external onPress={() => external(siteUrl("founder", locale))} />
      </Section>
    </Screen>
  );
}
