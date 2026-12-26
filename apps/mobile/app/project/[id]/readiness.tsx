import { Stack } from "expo-router";
import { useState } from "react";

import { fill } from "@/core/content";
import { ACTION_SERVICE, type AnswerScore, READINESS_DIMENSIONS, READINESS_MODEL_VERSION, READINESS_QUESTIONS, READINESS_QUESTION_ORDER, type ReadinessAnswers, isAnswerScore, missingAnswers, scoreReadiness } from "@/core/generated/readiness";
import { AddToEnquiry } from "@/features/enquiry/AddToEnquiry";
import { useApp } from "@/ui/app-context";
import { Meter } from "@/ui/charts";
import { Bullets, Card, Choice, Disclosure, Screen, Section, Txt } from "@/ui/kit";
import { ResultFooter } from "@/ui/ResultFooter";
import { ServiceLinks } from "@/ui/ServiceLinks";
import { useDraft } from "@/ui/use-draft";
import { useBack, Wizard } from "@/ui/Wizard";
import { withProject } from "@/ui/with-project";

interface Form { answers: ReadinessAnswers; step: number }
function toForm(raw: unknown): Form {
  const value = (raw && typeof raw === "object" ? raw : {}) as Partial<Form>;
  return { step: Math.min(Math.max(0, Number(value.step) || 0), READINESS_DIMENSIONS.length - 1), answers: Object.fromEntries(READINESS_QUESTION_ORDER.filter((q) => isAnswerScore(value.answers?.[q])).map((q) => [q, value.answers![q]])) };
}
const PHASES = ["d30", "d60", "d90"] as const;

export default withProject(function Readiness({ project, records }) {
  const { store, t, c, say } = useApp();
  const text = c.readiness;
  const { value: form, update, settle } = useDraft(() => toForm(records.readiness?.draft), (value) => store.saveDraft(project.id, "readiness", value));
  const result = scoreReadiness(form.answers);
  const [done, setDone] = useState(Boolean(records.readiness?.savedAt) && result.complete);
  const [tried, setTried] = useState(false);
  useBack(done, () => setDone(false));
  const dimension = READINESS_DIMENSIONS[form.step];
  const go = (step: number) => {
    setTried(false);
    update((f) => ({ ...f, step }));
  };

  if (done && result.complete) {
    const r = text.result;
    const saved = Boolean(records.readiness?.savedAt && records.readiness.modelVersion === READINESS_MODEL_VERSION && READINESS_QUESTION_ORDER.every((q) => (records.readiness!.inputs as ReadinessAnswers)[q] === form.answers[q]));
    const save = () => {
      settle();
      store.saveResult(project.id, "readiness", { draft: form, inputs: form.answers, result, modelVersion: READINESS_MODEL_VERSION });
      say(t.common.saved);
    };
    const item = (key: string): string => ((r.roadmap as Record<string, string>)[key] ?? (r.actions as Record<string, { title: string }>)[key]?.title ?? "");
    return (
      <Screen testID="readiness-result" footer={<ResultFooter saved={saved} onSave={save} onEdit={() => { setDone(false); go(0); }} />}>
        <Stack.Screen options={{ title: t.tools.items.readiness.title }} />
        <Card>
          <Txt v="small" tone="muted">{r.overallLabel}</Txt>
          <Txt v="number">{`${result.overall} ${r.outOf}`}</Txt>
          <Txt v="subheading">{r.bands[result.band].title}</Txt>
          <Txt tone="secondary">{r.bands[result.band].description}</Txt>
        </Card>
        <AddToEnquiry project={project} records={records} tool="readiness" draft={form} hint={t.enquiry.addReadiness} />
        {result.blockers.length > 0 ? <Section title={r.blockersTitle}>{result.blockers.map((b) => <Card key={b}><Txt v="label">{r.blockers[b].title}</Txt><Txt tone="secondary">{r.blockers[b].text}</Txt></Card>)}</Section> : null}
        <Section title={r.actionsTitle}>{result.actions.map((a, i) => <Card key={a}><Txt v="label">{`${i + 1}. ${r.actions[a].title}`}</Txt><Txt tone="secondary">{r.actions[a].text}</Txt></Card>)}</Section>
        <Section title={r.dimensionsTitle}><Card>{result.dimensions.map((d) => <Meter key={d.dimension} label={`${text.steps[d.dimension].title}, ${fill(r.weightLabel, { n: Math.round(d.weight * 100) })}`} value={d.score} />)}</Card></Section>
        <Section title={r.strengthsTitle}>{result.strengths.length > 0 ? <Bullets items={result.strengths.map((d) => text.steps[d].title)} /> : <Txt tone="secondary">{r.noStrengths}</Txt>}</Section>
        <Section title={r.gapsTitle}>{result.gaps.length > 0 ? <Bullets items={result.gaps.map((d) => text.steps[d].title)} /> : <Txt tone="secondary">{r.noGaps}</Txt>}</Section>
        <Section title={r.useCasesTitle}>{result.useCases.map((u) => <Card key={u}><Txt v="label">{r.useCases[u].title}</Txt><Txt tone="secondary">{r.useCases[u].text}</Txt></Card>)}</Section>
        <Section title={r.roadmapTitle}>{PHASES.map((p) => <Card key={p}><Txt v="label">{r.roadmapPhases[p]}</Txt><Bullets items={result.roadmap[p].map(item)} /></Card>)}</Section>
        <ServiceLinks title={r.serviceLabel} keys={[...new Set(result.actions.map((a) => ACTION_SERVICE[a]))]} />
        <Disclosure title={r.methodologyTitle}><Bullets items={[r.methodology.scale, r.methodology.weights, r.methodology.bands, r.methodology.blockers, ...r.methodology.limitations]} /></Disclosure>
        <Txt v="small" tone="muted">{r.methodology.disclaimer}</Txt>
      </Screen>
    );
  }

  const next = () => {
    setTried(true);
    if (missingAnswers(form.answers, dimension).length > 0) return say(t.common.missing);
    if (form.step < READINESS_DIMENSIONS.length - 1) return go(form.step + 1);
    const missing = missingAnswers(form.answers);
    if (missing.length > 0) return go(READINESS_DIMENSIONS.findIndex((d) => (READINESS_QUESTIONS[d] as readonly string[]).includes(missing[0])));
    setDone(true);
  };
  return (
    <>
      <Stack.Screen options={{ title: t.tools.items.readiness.title }} />
      <Wizard testID="readiness" step={form.step} total={READINESS_DIMENSIONS.length} title={text.steps[dimension].title} text={text.steps[dimension].description} onBack={form.step > 0 ? () => go(form.step - 1) : undefined} onNext={next} nextTitle={form.step === READINESS_DIMENSIONS.length - 1 ? t.common.seeResult : undefined}>
        {READINESS_QUESTIONS[dimension].map((q) => {
          const value = form.answers[q];
          return <Choice key={q} legend={text.questions[q].label} value={value === undefined ? undefined : String(value)} onChange={(v) => update((f) => ({ ...f, answers: { ...f.answers, [q]: Number(v) as AnswerScore } }))} options={text.questions[q].options.map((title, i) => ({ value: String(i), title }))} error={tried && value === undefined ? t.common.missing : undefined} testID={q} />;
        })}
      </Wizard>
    </>
  );
});
