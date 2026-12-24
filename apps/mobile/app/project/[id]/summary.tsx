import { Stack, useRouter } from "expo-router";
import { useState } from "react";

import { fill, service } from "@/core/content";
import { looksLikeSecret } from "@/core/generated/contact-validation";
import { SUMMARY_KEYS, type SummaryKey, summarise, toBrief } from "@/features/brief/model";
import { useApp } from "@/ui/app-context";
import { Bullets, Button, Buttons, Card, Field, Notice, Screen, Txt } from "@/ui/kit";
import { withProject } from "@/ui/with-project";

export default withProject(function Summary({ project }) {
  const { store, t, locale } = useApp();
  const router = useRouter();
  const [editing, setEditing] = useState<{ key: SummaryKey; text: string } | null>(null);
  const brief = toBrief(project.brief);
  const s = t.brief;
  const summary = summarise(project.kind, brief, locale, { unanswered: (q) => fill(s.unanswered, { q }), services: project.services.map((key) => fill(s.serviceItem, { name: service(locale, key).shortTitle })) });
  const empty: Record<SummaryKey, string> = { goals: s.noGoals, scope: s.noScope, dependencies: s.noDependencies, open: s.noOpen, next: s.noOpen };
  const save = (edited: typeof brief.edited) => {
    store.saveBrief(project.id, { ...brief, edited });
    setEditing(null);
  };
  return (
    <Screen testID="summary" footer={<Button title={t.project.share} icon="share" onPress={() => router.push(`/project/${project.id}/export`)} />}>
      <Stack.Screen options={{ title: s.summary }} />
      <Txt v="title">{project.name}</Txt>
      <Txt tone="muted">{s.summaryText}</Txt>
      {SUMMARY_KEYS.map((key) => (
        <Card key={key} testID={`summary-${key}`}>
          <Txt v="subheading">{s[key]}</Txt>
          {editing?.key === key ? (
            <>
              <Field label={s[key]} multiline maxLength={3000} value={editing.text} onChangeText={(text) => setEditing({ key, text })} error={looksLikeSecret(editing.text) ? t.common.secret : undefined} autoFocus />
              <Buttons>
                <Button title={t.common.save} onPress={() => save({ ...brief.edited, [key]: editing.text })} />
                <Button kind="plain" title={t.common.cancel} onPress={() => setEditing(null)} />
              </Buttons>
            </>
          ) : (
            <>
              {summary[key].length > 0 ? <Bullets items={summary[key]} /> : <Txt tone="muted">{empty[key]}</Txt>}
              {brief.edited[key] !== undefined ? <Txt v="small" tone="brand">{s.edited}</Txt> : null}
              <Button kind="plain" icon="pen" title={t.common.edit} onPress={() => setEditing({ key, text: summary[key].join("\n") })} testID={`summary-edit-${key}`} />
              {brief.edited[key] !== undefined ? <Button kind="plain" title={s.regenerate} onPress={() => save(Object.fromEntries(Object.entries(brief.edited).filter(([k]) => k !== key)))} /> : null}
            </>
          )}
        </Card>
      ))}
      <Notice>{s.note}</Notice>
      <Button kind="secondary" title={s.editAnswers} onPress={() => router.replace(`/project/${project.id}/brief`)} />
    </Screen>
  );
});
