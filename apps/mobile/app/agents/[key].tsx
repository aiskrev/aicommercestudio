import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";

import { fill } from "@/core/content";
import { LIBRARY, agentText, isTeamAgent, workflowText } from "@/core/generated/agent-library";
import { addAgent } from "@/core/generated/ai-team";
import { appConfig } from "@/data/config";
import { changeBrief } from "@/features/enquiry/brief";
import { withAgent } from "@/features/enquiry/facts";
import { ProjectPicker } from "@/features/projects/ProjectPicker";
import { texts } from "@/features/solution/model";
import { toTeamForm } from "@/features/team/model";
import { useApp } from "@/ui/app-context";
import { Bullets, Button, Card, KeyValue, Notice, Screen, Section, Txt } from "@/ui/kit";
import { NotFound } from "@/ui/with-project";

export default function Agent() {
  const { store, t, c, say } = useApp();
  const router = useRouter();
  const { key } = useLocalSearchParams<{ key: string }>();
  const [picking, setPicking] = useState<"team" | "solution" | "enquiry" | null>(null);
  const entry = LIBRARY.find((e) => e.key === key);
  if (!entry) return <NotFound />;
  const x = c.library;
  const d = x.detail;
  const text = agentText(texts(c), entry.key);
  const profile = x.profiles[entry.key];
  const integration = (keys: typeof entry.systems) => keys.map((k) => c.team.integrations[k]);
  const workflow = entry.workflows[0];
  return (
    <Screen testID="agent">
      <Stack.Screen options={{ title: t.tools.items.library.title }} />
      <Txt v="title">{text.name}</Txt>
      <Txt tone="secondary">{text.purpose}</Txt>
      <Notice>{x.note}</Notice>
      <Card>
        <KeyValue label={d.risk} value={x.risk[entry.risk]} />
        <Txt v="small" tone="muted">{x.riskText[entry.risk]}</Txt>
        <KeyValue label={d.complexity} value={c.team.complexity[entry.complexity]} />
        <KeyValue label={d.approval} value={fill(d.approvalMinimum, { checkpoint: c.team.checkpoints[entry.approval].title })} />
      </Card>
      {entry.inTeam && isTeamAgent(entry.key) ? <Button icon="users" title={d.useInTeam} onPress={() => setPicking("team")} testID="agent-to-team" /> : <Txt v="small" tone="muted">{d.libraryOnly}</Txt>}
      {workflow ? <Button kind="secondary" icon="plug" title={d.useInBuilder} onPress={() => setPicking("solution")} testID="agent-to-solution" /> : null}
      {appConfig.projectBrief ? <Button kind="secondary" icon="plus" title={t.enquiry.addAgent} onPress={() => setPicking("enquiry")} testID="agent-to-enquiry" /> : null}
      <Section title={d.departments}><Bullets items={entry.departments.map((k) => c.team.departments.options[k].title)} /></Section>
      <Section title={d.inputs}><Bullets items={text.inputs} /></Section>
      <Section title={d.outputs}><Bullets items={text.outputs} /></Section>
      <Section title={d.dataSources}>{entry.dataSources.length > 0 ? <Bullets items={integration(entry.dataSources)} /> : <Txt tone="secondary">{d.noDataSources}</Txt>}</Section>
      <Section title={d.sensitivity}><Txt tone="secondary">{text.sensitivityNote}</Txt></Section>
      <Section title={d.integrations}><Bullets items={integration(entry.systems)} /></Section>
      <Section title={d.dependencies}>{entry.requires.length > 0 ? <Bullets items={entry.requires.map((k) => agentText(texts(c), k).name)} /> : <Txt tone="secondary">{d.noDependencies}</Txt>}</Section>
      <Section title={d.prerequisites}><Bullets items={profile.prerequisites} /></Section>
      <Section title={d.risks}><Bullets items={profile.risks} /></Section>
      <Section title={d.approvalPoints}><Bullets items={profile.approvals} /></Section>
      <Section title={d.workflows}>
        {entry.workflows.length > 0 ? <Bullets items={entry.workflows.map((w) => `${workflowText(texts(c), w).title}: ${workflowText(texts(c), w).outcome}`)} /> : <Txt tone="secondary">{d.anyWorkflow}</Txt>}
        <Txt v="small" tone="muted">{d.workflowsNote}</Txt>
      </Section>
      <ProjectPicker
        open={picking !== null}
        onClose={() => setPicking(null)}
        onPick={(project) => {
          const action = picking;
          setPicking(null);
          if (action === "enquiry") {
            changeBrief(store, project.id, (brief) => withAgent(brief, entry.key));
            say(t.enquiry.added);
            router.push(`/project/${project.id}/enquiry`);
          } else if (action === "team" && isTeamAgent(entry.key)) {
            const form = toTeamForm(store.records(project.id).team?.draft);
            // Costs belong to the previous set of agents.
            store.saveDraft(project.id, "team", { ...form, chosen: addAgent(form.chosen, entry.key), costs: undefined });
            say(t.common.saved);
            router.push(`/project/${project.id}/team`);
          } else router.push({ pathname: "/project/[id]/solution", params: { id: project.id, workflow } });
        }}
      />
    </Screen>
  );
}
