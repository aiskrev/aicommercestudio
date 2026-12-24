import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";

import { service, serviceKeys } from "@/core/content";
import type { ServiceKey } from "@/core/generated/types";
import { ProjectPicker } from "@/features/projects/ProjectPicker";
import { useApp } from "@/ui/app-context";
import { Bullets, Button, Card, Disclosure, Notice, Screen, Section, Txt } from "@/ui/kit";
import { ServiceLinks } from "@/ui/ServiceLinks";
import { NotFound } from "@/ui/with-project";

export default function ServicePage() {
  const { store, t, c, locale, say } = useApp();
  const router = useRouter();
  const { key } = useLocalSearchParams<{ key: string }>();
  const [picking, setPicking] = useState<"add" | "quote" | null>(null);
  if (!(serviceKeys as string[]).includes(key)) return <NotFound />;
  const s = service(locale, key as ServiceKey);
  return (
    <Screen testID="service">
      <Stack.Screen options={{ title: s.shortTitle }} />
      <Txt v="title">{s.title}</Txt>
      <Txt tone="secondary">{s.intro}</Txt>
      <Button icon="plus" title={t.studio.addToProject} onPress={() => setPicking("add")} testID="service-add" />
      <Button kind="secondary" icon="mail" title={t.studio.prepareQuote} onPress={() => setPicking("quote")} />
      <Section title={t.studio.signals}><Bullets items={s.signals} /></Section>
      <Section title={t.studio.includes}>{s.capabilities.map((x) => <Card key={x.title}><Txt v="label">{x.title}</Txt><Txt tone="secondary">{x.description}</Txt></Card>)}</Section>
      <Section title={t.studio.deliverables}><Bullets items={s.deliverables} /></Section>
      <Section title={t.studio.inputs}><Bullets items={s.inputs} /></Section>
      <Bullets items={s.engagement} />
      <Section title={t.studio.faq}>{s.faqs.map((f) => <Disclosure key={f.question} title={f.question}><Txt tone="secondary">{f.answer}</Txt></Disclosure>)}</Section>
      <ServiceLinks title={t.studio.services} keys={s.related as ServiceKey[]} />
      <Notice>{c.packages.labels.priceOnQuote}</Notice>
      <ProjectPicker
        open={picking !== null}
        onClose={() => setPicking(null)}
        onPick={(project) => {
          const action = picking;
          setPicking(null);
          store.setServices(project.id, [...project.services, key as ServiceKey]);
          say(t.studio.added);
          router.push(action === "quote" ? `/project/${project.id}/quote` : `/project/${project.id}`);
        }}
      />
    </Screen>
  );
}
