import { Stack, useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { fill } from "@/core/content";
import { CRITERIA, CRITERION_DIRECTION, type Criterion, FINDER_MODEL_VERSION, type Level, MAX_NAME_LENGTH, MAX_PROCESSES, type Opportunity, PROCESS_AREAS, type ProcessInput, cleanProcessName, missingCriteria, rankOpportunities, suggestPilot } from "@/core/generated/finder";
import { AddToEnquiry } from "@/features/enquiry/AddToEnquiry";
import { emptyProcess, finderComplete, nameValid, processComplete, toFinderForm } from "@/features/finder/model";
import { toRoiForm, withProcess } from "@/features/roi/model";
import { useApp } from "@/ui/app-context";
import { Meter } from "@/ui/charts";
import { Bullets, Button, Card, Choice, Disclosure, ErrorText, Field, LinkRow, Notice, Screen, Segments, Txt } from "@/ui/kit";
import { ResultFooter } from "@/ui/ResultFooter";
import { ServiceLinks } from "@/ui/ServiceLinks";
import { Sheet } from "@/ui/Sheet";
import { useDraft } from "@/ui/use-draft";
import { useBack } from "@/ui/Wizard";
import { withProject } from "@/ui/with-project";

type View_ = { kind: "list" } | { kind: "rate"; index: number } | { kind: "result" };

export default withProject(function Finder({ project, records }) {
  const { store, t, c, say } = useApp();
  const router = useRouter();
  const f = c.finder;
  const { value: form, update, flush, settle } = useDraft(() => toFinderForm(records.finder?.draft), (value) => store.saveDraft(project.id, "finder", value));
  const [view, setView] = useState<View_>(records.finder?.savedAt && finderComplete(form) ? { kind: "result" } : { kind: "list" });
  const [tried, setTried] = useState(false);
  const [active, setActive] = useState<Criterion | null>(null);
  const [target, setTarget] = useState<string | null>(null);
  useBack(view.kind !== "list", () => setView({ kind: "list" }));

  const patch = (index: number, change: (p: ProcessInput) => ProcessInput) => update((x) => ({ processes: x.processes.map((p, i) => (i === index ? change(p) : p)) }));
  const saved = Boolean(records.finder?.savedAt && records.finder.modelVersion === FINDER_MODEL_VERSION && JSON.stringify((records.finder.inputs as typeof form).processes) === JSON.stringify(form.processes));
  const openRating = (index: number) => {
    setActive(missingCriteria(form.processes[index].ratings)[0] ?? null);
    setView({ kind: "rate", index });
  };
  const showResult = () => {
    setTried(true);
    if (!finderComplete(form)) return say(f.errors.summary);
    setView({ kind: "result" });
  };
  const save = () => {
    settle();
    store.saveResult(project.id, "finder", { draft: form, inputs: form, result: rankOpportunities(form.processes), modelVersion: FINDER_MODEL_VERSION });
    say(t.common.saved);
  };
  /** Only the name goes to the calculator: volume, time and costs have to be measured. */
  const toRoi = (id: string, name: string) => {
    flush();
    store.saveDraft(id, "roi", withProcess(toRoiForm(store.records(id).roi?.draft), name));
    setTarget(null);
    router.push(`/project/${id}/roi`);
  };

  if (view.kind === "rate" && form.processes[view.index]) {
    const index = view.index;
    const process = form.processes[index];
    const missing = missingCriteria(process.ratings);
    const done = CRITERIA.length - missing.length;
    const rate = (criterion: Criterion, level: Level) => {
      patch(index, (p) => ({ ...p, ratings: { ...p.ratings, [criterion]: level } }));
      setActive(missing.find((k) => k !== criterion) ?? null);
    };
    return (
      <Screen key={`rate-${index}`} testID="finder-rate" footer={<Button title={t.common.done} onPress={() => setView({ kind: "list" })} testID="finder-rate-done" />}>
        <Stack.Screen options={{ title: t.tools.items.finder.title }} />
        <Txt v="heading">{fill(f.rate.title, { name: cleanProcessName(process.name) || fill(f.processes.nameLabel, { n: index + 1 }) })}</Txt>
        <Txt tone="muted">{f.rate.text}</Txt>
        <Meter label={fill(f.rate.progress, { done, total: CRITERIA.length })} value={(done / CRITERIA.length) * 100} text="" />
        {CRITERIA.map((criterion) => {
          const text = f.criteria[criterion];
          const level = process.ratings[criterion];
          if (active !== criterion) {
            return <LinkRow key={criterion} title={text.label} badge={level === undefined ? undefined : text.levels[level]} text={level === undefined ? (tried ? f.errors.rating : text.question) : undefined} icon={level === undefined ? undefined : "check"} onPress={() => setActive(criterion)} testID={`criterion-${criterion}`} />;
          }
          return (
            <Card key={criterion}>
              <Txt v="subheading">{text.label}</Txt>
              <Choice legend={text.question} hint={f.directionHint[CRITERION_DIRECTION[criterion]]} value={level === undefined ? undefined : String(level)} onChange={(v) => rate(criterion, Number(v) as Level)} options={text.levels.map((title, i) => ({ value: String(i), title }))} testID={`rate-${criterion}`} />
            </Card>
          );
        })}
      </Screen>
    );
  }

  if (view.kind === "result" && finderComplete(form)) {
    const ranked = rankOpportunities(form.processes);
    const pilot = suggestPilot(ranked);
    const pilotProcess = pilot ? ranked.find((o) => o.index === pilot.index) : null;
    return (
      <Screen key="result" testID="finder-result" footer={<ResultFooter saved={saved} onSave={save} onEdit={() => setView({ kind: "list" })} />}>
        <Stack.Screen options={{ title: t.tools.items.finder.title }} />
        <Txt v="heading">{f.result.title}</Txt>
        <Txt tone="muted">{f.result.lead}</Txt>
        <Card>
          <Txt v="subheading">{f.pilot.title}</Txt>
          {pilot && pilotProcess ? (
            <>
              <Txt tone="secondary">{fill(f.pilot.text, { name: pilotProcess.name, pattern: f.patterns[pilot.pattern].title })}</Txt>
              {pilot.approvalRequired ? <Txt v="small" tone="muted">{f.pilot.approval}</Txt> : null}
              <Txt v="small" tone="muted">{fill(f.pilot.weeks, { min: pilot.weeks[0], max: pilot.weeks[1] })}</Txt>
            </>
          ) : <Txt tone="secondary">{f.pilot.none}</Txt>}
        </Card>
        <AddToEnquiry project={project} records={records} tool="finder" draft={form} hint={t.enquiry.addFinder} />
        {ranked.map((o) => <OpportunityCard key={o.index} o={o} onRoi={() => setTarget(o.name)} />)}
        <Disclosure title={f.methodologyTitle}><Bullets items={f.methodology} /></Disclosure>
        <Txt v="small" tone="muted">{f.result.suitabilityNote}</Txt>
        <Txt v="small" tone="muted">{f.disclaimer}</Txt>
        <Sheet title={t.finder.roiTitle} open={target !== null} onClose={() => setTarget(null)}>
          <Txt tone="muted">{t.finder.roiHereText}</Txt>
          <Button title={t.finder.roiHere} onPress={() => toRoi(project.id, target!)} testID="roi-here" />
          <Button kind="secondary" title={t.finder.roiNew} onPress={() => toRoi(store.create("automation", target!), target!)} testID="roi-new" />
        </Sheet>
      </Screen>
    );
  }

  return (
    <Screen key="list" testID="finder" footer={<Button title={t.finder.toResult} onPress={showResult} testID="finder-see" />}>
      <Stack.Screen options={{ title: t.tools.items.finder.title }} />
      <Txt v="heading">{f.processes.title}</Txt>
      <Txt tone="muted">{f.processes.text}</Txt>
      {form.processes.map((process, i) => {
        const done = CRITERIA.length - missingCriteria(process.ratings).length;
        return (
          <Card key={i}>
            <Field label={fill(f.processes.nameLabel, { n: i + 1 })} placeholder={f.processes.namePlaceholder} value={process.name} maxLength={MAX_NAME_LENGTH} onChangeText={(name) => patch(i, (p) => ({ ...p, name }))} error={tried && !nameValid(process.name) ? f.errors.name : undefined} testID={`process-${i}`} />
            <Txt v="label">{f.processes.areaLabel}</Txt>
            <Segments label={f.processes.areaLabel} value={process.area} onChange={(area) => patch(i, (p) => ({ ...p, area }))} options={PROCESS_AREAS.map((area) => ({ value: area, title: c.team.departments.options[area].title }))} />
            <Button kind="secondary" title={`${done > 0 ? t.finder.editRatings : fill(f.rate.title, { name: "" }).replace(/[:\s]+$/, "")} (${fill(f.rate.progress, { done, total: CRITERIA.length })})`} onPress={() => openRating(i)} testID={`rate-${i}`} />
            {tried && !processComplete(process) && nameValid(process.name) ? <ErrorText>{f.errors.rating}</ErrorText> : null}
            {form.processes.length > 1 ? <Button kind="plain" title={fill(f.processes.remove, { n: i + 1 })} onPress={() => update((x) => ({ processes: x.processes.filter((_, j) => j !== i) }))} /> : null}
          </Card>
        );
      })}
      {form.processes.length < MAX_PROCESSES ? <Button kind="secondary" icon="plus" title={f.processes.add} onPress={() => update((x) => ({ processes: [...x.processes, emptyProcess()] }))} testID="process-add" /> : <Txt v="small" tone="muted">{fill(f.processes.max, { n: MAX_PROCESSES })}</Txt>}
    </Screen>
  );
});

function OpportunityCard({ o, onRoi }: { o: Opportunity; onRoi: () => void }) {
  const { t, c } = useApp();
  const f = c.finder;
  const r = f.result;
  return (
    <Card testID={`opportunity-${o.rank}`}>
      <Txt v="subheading">{`${fill(r.rank, { n: o.rank })} ${o.name}`}</Txt>
      <Txt v="label" tone="brand">{f.categories[o.category].title}</Txt>
      <Txt v="small" tone="muted">{f.categories[o.category].text}</Txt>
      <Meter label={r.suitability} value={o.suitability} text={`${o.suitability} ${r.outOf}`} />
      <View style={{ gap: 4 }}>
        <Txt v="label">{r.patternLabel}</Txt>
        <Txt tone="secondary">{`${f.patterns[o.pattern].title}. ${f.patterns[o.pattern].text}`}</Txt>
      </View>
      <Txt tone="secondary">{`${r.riskLabel}: ${r.risks[o.risk]}`}</Txt>
      {o.approvalRequired ? <Notice tone="warning">{r.approvalMandatory}</Notice> : null}
      <Txt v="label">{r.blockersLabel}</Txt>
      {o.blockers.length > 0 ? <Bullets items={o.blockers.map((b) => f.blockers[b])} /> : <Txt tone="secondary">{r.noBlockers}</Txt>}
      <Txt v="label">{r.stepsLabel}</Txt>
      <Bullets items={o.nextSteps.map((s) => f.nextSteps[s])} />
      <Disclosure title={r.breakdownLabel}>
        <Meter label={r.subscores.fit.label} value={o.fit} />
        <Meter label={r.subscores.value.label} value={o.value} />
        <Meter label={r.subscores.effort.label} value={o.effort} />
        {CRITERIA.map((k) => <Meter key={k} label={f.criteria[k].label} value={o.breakdown[k]} />)}
      </Disclosure>
      <Txt v="label">{r.agentsLabel}</Txt>
      {o.agents.length > 0 ? <Bullets items={o.agents.map((a) => c.team.agents[a].name)} /> : <Txt tone="secondary">{o.pattern === "fix_first" ? r.agentsLater : r.noAgents}</Txt>}
      <Button icon="chart" title={t.finder.toRoi} onPress={onRoi} testID={`opportunity-roi-${o.rank}`} />
      <Disclosure title={r.servicesLabel}><ServiceLinks title="" keys={o.services} /></Disclosure>
    </Card>
  );
}
