import { useRouter } from "expo-router";
import { useState } from "react";

import { fill } from "@/core/content";
import { NAME_MAX, type Project, cleanName } from "@/data/projects";
import { useApp } from "@/ui/app-context";
import { confirm } from "@/ui/dialogs";
import { Button, Field } from "@/ui/kit";
import { Sheet } from "@/ui/Sheet";

/** Rename, duplicate, archive and delete, from the list and from the project itself. */
export function ProjectActions({ project, onClose, onDeleted }: { project: Project; onClose: () => void; onDeleted?: () => void }) {
  const { store, t, say } = useApp();
  const router = useRouter();
  const [name, setName] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const p = t.projects;

  const rename = () => {
    if (cleanName(name ?? "").length < 2) return setError(true);
    store.rename(project.id, name!);
    say(t.common.saved);
    onClose();
  };
  const duplicate = () => {
    const id = store.duplicate(project.id, fill(p.copyName, { name: project.name }));
    say(p.duplicated);
    onClose();
    router.push(`/project/${id}`);
  };
  const archive = () => {
    store.setArchived(project.id, !project.archived);
    say(project.archived ? p.restoredDone : p.archivedDone);
    onClose();
  };
  const remove = () =>
    confirm({
      title: fill(p.deleteTitle, { name: project.name }),
      text: p.deleteText,
      ok: t.common.delete,
      cancel: t.common.cancel,
      destructive: true,
      onOk: () => {
        onClose();
        onDeleted?.();
        store.remove(project.id);
        say(p.deletedDone);
      },
    });

  return (
    <Sheet title={name === null ? project.name : p.renameTitle} open onClose={onClose}>
      {name === null ? (
        <>
          <Button kind="secondary" icon="copy" title={p.duplicate} onPress={duplicate} testID="action-duplicate" />
          <Button kind="secondary" icon="pen" title={p.rename} onPress={() => setName(project.name)} testID="action-rename" />
          <Button kind="secondary" icon="archive" title={project.archived ? p.restore : p.archive} onPress={archive} testID="action-archive" />
          <Button kind="danger" title={t.common.delete} onPress={remove} testID="action-delete" />
        </>
      ) : (
        <>
          <Field label={t.newProject.name} value={name} onChangeText={(text) => { setName(text); setError(false); }} maxLength={NAME_MAX} error={error ? t.newProject.nameError : undefined} autoFocus testID="rename-name" onSubmitEditing={rename} returnKeyType="done" />
          <Button title={t.common.save} onPress={rename} testID="rename-save" />
        </>
      )}
    </Sheet>
  );
}
