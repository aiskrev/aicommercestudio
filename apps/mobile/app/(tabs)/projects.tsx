import { useRouter } from "expo-router";
import { useState } from "react";
import { FlatList, View } from "react-native";

import { PROJECT_KINDS, type Project, type ProjectKind } from "@/data/projects";
import { ProjectActions } from "@/features/projects/ProjectActions";
import { formatDate } from "@/lib/format";
import { useApp } from "@/ui/app-context";
import { Button, Empty, Field, IconButton, LinkRow, Segments, styles } from "@/ui/kit";
import { space } from "@/ui/theme";

export default function Projects() {
  const { store, t, locale, colors } = useApp();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<ProjectKind | "all">("all");
  const [archived, setArchived] = useState<"active" | "archived">("active");
  const [selected, setSelected] = useState<Project | null>(null);
  const projects = store.list({ query, kind: kind === "all" ? undefined : kind, archived: archived === "archived" });
  const filtered = Boolean(query.trim()) || kind !== "all";
  const p = t.projects;

  const header = (
    <View style={{ gap: space.m, paddingBottom: space.m }}>
      <View style={{ gap: space.s }}>
        <Button icon="plus" title={t.home.newProject} onPress={() => router.push("/project/new")} testID="projects-new" />
        <Button kind="secondary" icon="swap" title={p.compare} onPress={() => router.push("/compare")} testID="projects-compare" />
      </View>
      <Field label={p.search} value={query} onChangeText={setQuery} autoCorrect={false} returnKeyType="search" testID="projects-search" />
      <Segments label={t.newProject.kind} value={kind} onChange={setKind} testID="projects-kind" options={[{ value: "all", title: t.common.all }, ...PROJECT_KINDS.map((k) => ({ value: k, title: t.kinds[k].title }))]} />
      <Segments label={p.title} value={archived} onChange={setArchived} testID="projects-archived" options={[{ value: "active", title: p.active }, { value: "archived", title: p.archived }]} />
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: colors.page }} testID="projects">
      <FlatList
        data={projects}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={header}
        ListEmptyComponent={filtered ? <Empty title={p.noMatch} text={p.noMatchText} /> : archived === "archived" ? <Empty title={p.emptyArchive} /> : <Empty title={p.empty} text={p.emptyText} />}
        ItemSeparatorComponent={() => <View style={{ height: space.s }} />}
        renderItem={({ item }) => (
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <View style={styles.grow}><LinkRow title={item.name} text={`${t.kinds[item.kind].title}, ${formatDate(item.updatedAt, locale)}`} onPress={() => router.push(`/project/${item.id}`)} testID="project-row" /></View>
            <IconButton icon="settings" label={`${p.actions}: ${item.name}`} onPress={() => setSelected(item)} testID="project-actions" />
          </View>
        )}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: space.l, width: "100%", maxWidth: 752, alignSelf: "center" }}
        initialNumToRender={12}
      />
      {selected ? <ProjectActions project={selected} onClose={() => setSelected(null)} /> : null}
    </View>
  );
}
