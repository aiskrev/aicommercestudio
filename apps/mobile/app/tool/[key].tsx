import { Stack, useLocalSearchParams, useRouter } from "expo-router";

import { isProjectTool } from "@/features/projects/tools";
import { formatDate } from "@/lib/format";
import { useApp } from "@/ui/app-context";
import { Button, Card, LinkRow, Screen, Section, Txt } from "@/ui/kit";
import { NotFound } from "@/ui/with-project";

export default function Tool() {
  const { store, t, locale } = useApp();
  const router = useRouter();
  const { key } = useLocalSearchParams<{ key: string }>();
  if (!isProjectTool(key)) return <NotFound />;
  const tool = t.tools.items[key];
  const projects = store.list();
  return (
    <Screen testID={`tool-page-${key}`}>
      <Stack.Screen options={{ title: tool.title }} />
      <Txt v="heading">{tool.solves}</Txt>
      <Card>
        <Txt v="label">{t.tools.needs}</Txt>
        <Txt tone="secondary">{tool.needs}</Txt>
        <Txt v="label">{t.tools.gives}</Txt>
        <Txt tone="secondary">{tool.gives}</Txt>
      </Card>
      <Section title={t.tools.pickProject}>
        <Button icon="plus" title={t.tools.newForTool} onPress={() => router.push({ pathname: "/project/new", params: { tool: key } })} testID="tool-new-project" />
        {projects.slice(0, 20).map((p) => <LinkRow key={p.id} title={p.name} text={`${t.kinds[p.kind].title}, ${formatDate(p.updatedAt, locale)}`} onPress={() => router.push(`/project/${p.id}/${key}`)} />)}
        {projects.length > 20 ? <Button kind="plain" title={t.home.seeAll} onPress={() => router.navigate("/projects")} /> : null}
      </Section>
    </Screen>
  );
}
