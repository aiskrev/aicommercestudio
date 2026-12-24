import { useRouter } from "expo-router";

import type { Project } from "@/data/projects";
import { useApp } from "@/ui/app-context";
import { Button, LinkRow, Txt } from "@/ui/kit";
import { Sheet } from "@/ui/Sheet";

/** "In which project?" for actions that start outside a project. */
export function ProjectPicker({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (project: Project) => void }) {
  const { store, t } = useApp();
  const router = useRouter();
  const projects = open ? store.list().slice(0, 30) : [];
  return (
    <Sheet title={t.tools.pickProject} open={open} onClose={onClose}>
      {projects.map((p) => <LinkRow key={p.id} title={p.name} text={t.kinds[p.kind].title} onPress={() => onPick(p)} testID="pick-project" />)}
      {projects.length === 0 ? <Txt tone="muted">{t.projects.empty}</Txt> : null}
      <Button kind="secondary" icon="plus" title={t.home.newProject} onPress={() => { onClose(); router.push("/project/new"); }} />
    </Sheet>
  );
}
