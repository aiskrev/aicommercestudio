import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";

import { NAME_MAX, PROJECT_KINDS, type ProjectKind, cleanName, isProjectKind } from "@/data/projects";
import { isProjectTool } from "@/features/projects/tools";
import { useApp } from "@/ui/app-context";
import { Button, Choice, Field, Screen } from "@/ui/kit";

export default function NewProject() {
  const { store, t } = useApp();
  const router = useRouter();
  const params = useLocalSearchParams<{ kind?: string; tool?: string }>();
  const [kind, setKind] = useState<ProjectKind | undefined>(isProjectKind(params.kind) ? params.kind : isProjectTool(params.tool) && params.tool !== "brief" ? "automation" : undefined);
  const [name, setName] = useState("");
  const [tried, setTried] = useState(false);
  const nameOk = cleanName(name).length >= 2;

  const create = () => {
    setTried(true);
    if (!kind || !nameOk) return;
    const id = store.create(kind, name);
    router.replace(`/project/${id}`);
    if (isProjectTool(params.tool)) router.push(`/project/${id}/${params.tool}`);
  };
  return (
    <Screen testID="new-project" footer={<Button title={t.newProject.create} onPress={create} testID="create-project" />}>
      <Stack.Screen options={{ title: t.newProject.title }} />
      <Field label={t.newProject.name} hint={t.newProject.nameHint} placeholder={t.newProject.namePlaceholder} value={name} onChangeText={setName} maxLength={NAME_MAX} error={tried && !nameOk ? t.newProject.nameError : undefined} returnKeyType="done" testID="project-name" />
      <Choice legend={t.newProject.kind} options={PROJECT_KINDS.map((k) => ({ value: k, title: t.kinds[k].title, text: t.kinds[k].text }))} value={kind} onChange={setKind} error={tried && !kind ? t.newProject.kindError : undefined} testID="kind" />
    </Screen>
  );
}
