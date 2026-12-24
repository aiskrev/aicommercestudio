import { useRouter } from "expo-router";

import { fill } from "@/core/content";
import { PROJECT_KINDS } from "@/data/projects";
import { formatDate } from "@/lib/format";
import { useApp } from "@/ui/app-context";
import { Button, Card, LinkRow, Screen, Section, Txt } from "@/ui/kit";

const KIND_ICON = { website: "building", store: "store", automation: "workflow", support: "wrench" } as const;

export default function Home() {
  const { store, t, locale } = useApp();
  const router = useRouter();
  const projects = store.list();
  const [last, ...others] = projects;
  return (
    <Screen tabs testID="home">
      <Txt v="title">{t.home.title}</Txt>
      <Txt tone="muted">{t.home.lead}</Txt>
      {last ? (
        <Card>
          <Txt v="small" tone="muted">{t.kinds[last.kind].title}</Txt>
          <Txt v="subheading">{last.name}</Txt>
          <Txt v="small" tone="muted">{fill(t.home.continueText, { date: formatDate(last.updatedAt, locale) })}</Txt>
          <Button title={t.home.continue} onPress={() => router.push(`/project/${last.id}`)} testID="home-continue" />
        </Card>
      ) : null}
      <Button kind={last ? "secondary" : "primary"} icon="plus" title={t.home.newProject} onPress={() => router.push("/project/new")} testID="home-new" />
      <Section title={t.home.start}>
        {PROJECT_KINDS.map((kind) => <LinkRow key={kind} icon={KIND_ICON[kind]} title={t.kinds[kind].title} text={t.kinds[kind].text} onPress={() => router.push({ pathname: "/project/new", params: { kind } })} testID={`home-kind-${kind}`} />)}
      </Section>
      {others.length > 0 ? (
        <Section title={t.home.recent}>
          {others.slice(0, 3).map((p) => <LinkRow key={p.id} title={p.name} text={`${t.kinds[p.kind].title}, ${formatDate(p.updatedAt, locale)}`} onPress={() => router.push(`/project/${p.id}`)} />)}
          <Button kind="plain" title={t.home.seeAll} onPress={() => router.navigate("/projects")} />
        </Section>
      ) : null}
      <Txt v="small" tone="muted">{t.home.privacy}</Txt>
    </Screen>
  );
}
