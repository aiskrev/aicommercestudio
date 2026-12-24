import { Stack, useRouter } from "expo-router";

import { looksLikeSecret } from "@/core/generated/contact-validation";
import { type Answer, type Brief, choose, isVisible, toBrief } from "@/features/brief/model";
import { BRIEF_STEPS, type Question, TEXT_MAX, UNKNOWN } from "@/features/brief/questions";
import { useApp } from "@/ui/app-context";
import { Choice, Field, Txt } from "@/ui/kit";
import { useDraft } from "@/ui/use-draft";
import { Wizard } from "@/ui/Wizard";
import { withProject } from "@/ui/with-project";

export default withProject(function BriefScreen({ project }) {
  const { store, t, locale } = useApp();
  const router = useRouter();
  const { value: brief, update, flush } = useDraft<Brief>(() => toBrief(project.brief), (value) => store.saveBrief(project.id, value));
  const steps = BRIEF_STEPS[project.kind];
  const index = Math.min(Math.max(0, brief.step ?? 0), steps.length - 1);
  const step = steps[index];
  const go = (next: number) => update((b) => ({ ...b, step: next }));
  const answer = (id: string, value: Answer) => update((b) => ({ ...b, answers: { ...b.answers, [id]: value } }));
  const next = () => {
    if (index < steps.length - 1) return go(index + 1);
    go(0);
    flush();
    router.replace(`/project/${project.id}/summary`);
  };
  const control = (q: Question) => {
    const value = brief.answers[q.id];
    if (q.type === "text") {
      const text = typeof value === "string" ? value : "";
      return <Field key={q.id} label={q.label[locale]} hint={q.hint?.[locale]} multiline maxLength={TEXT_MAX} value={text} onChangeText={(v) => answer(q.id, v)} error={looksLikeSecret(text) ? t.common.secret : undefined} testID={`brief-${q.id}`} />;
    }
    return (
      <Choice
        key={q.id}
        legend={q.label[locale]}
        hint={q.hint?.[locale]}
        multi={q.type === "multi"}
        value={value ?? ""}
        onChange={(key) => answer(q.id, choose(q, value, key))}
        options={[...(q.options ?? []).map((o) => ({ value: o.key, title: o.text[locale] })), { value: UNKNOWN, title: t.brief.unknown }]}
        testID={`brief-${q.id}`}
      />
    );
  };
  return (
    <>
      <Stack.Screen options={{ title: t.brief.title }} />
      <Wizard testID="brief" step={index} total={steps.length} title={step.title[locale]} text={index === 0 ? t.brief.intro : undefined} onBack={index > 0 ? () => go(index - 1) : undefined} onNext={next} nextTitle={index === steps.length - 1 ? t.brief.toSummary : undefined}>
        {step.questions.filter((q) => isVisible(q, brief.answers)).map(control)}
        {step.questions.every((q) => !isVisible(q, brief.answers)) ? <Txt tone="muted">{t.common.none}</Txt> : null}
      </Wizard>
    </>
  );
});
