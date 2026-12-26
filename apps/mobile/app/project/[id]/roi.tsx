import { Stack, useRouter } from "expo-router";
import { useMemo, useRef, useState } from "react";
import { type ScrollViewInstance, View } from "react-native";

import { fill } from "@/core/content";
import { HORIZONS, REALIZATION_OPTIONS, ROI_BOUNDS, type RoiField, calculateScenarios } from "@/core/generated/roi";
import { AddToEnquiry } from "@/features/enquiry/AddToEnquiry";
import { RoiResultView } from "@/features/roi/ResultView";
import { ROI_MODEL_VERSION, calculate, editField, sameInputs, savedRoi, toRoiForm } from "@/features/roi/model";
import { formatDate, formatNumber } from "@/lib/format";
import { useApp } from "@/ui/app-context";
import { Bullets, Button, Choice, Field, Notice, Screen, Section, Segments, Txt } from "@/ui/kit";
import { space } from "@/ui/theme";
import { useDraft } from "@/ui/use-draft";
import { withProject } from "@/ui/with-project";

const GROUPS: { key: "process" | "automation" | "costs"; fields: RoiField[] }[] = [
  { key: "process", fields: ["volume", "minutes", "hourlyCost"] },
  { key: "automation", fields: ["coverage", "timeReduction", "reviewMinutes", "exceptionRate"] },
  { key: "costs", fields: ["implementationCost", "runCost", "maintenanceCost"] },
];
type Tab = "form" | "result" | "saved";

export default withProject(function Roi({ project, records }) {
  const { store, t, c, locale, say } = useApp();
  const router = useRouter();
  const scroll = useRef<ScrollViewInstance>(null);
  const saved = savedRoi(records.roi);
  const { value: form, update, settle } = useDraft(() => toRoiForm(records.roi?.draft), (draft) => store.saveDraft(project.id, "roi", draft));
  const { inputs, errors, results } = useMemo(() => calculate(form), [form]);
  const [view, setView] = useState<Tab>(inputs ? "result" : "form");
  const [touched, setTouched] = useState<Partial<Record<RoiField, boolean>>>({});
  const [showAll, setShowAll] = useState(false);

  const current = Boolean(saved && inputs && saved.modelVersion === ROI_MODEL_VERSION && sameInputs(saved.inputs, inputs));
  const error = (field: RoiField) => {
    const kind = errors[field];
    const { min, max } = ROI_BOUNDS[field];
    return kind && (showAll || touched[field]) ? fill(c.roi.errors[kind], { min: formatNumber(min, locale), max: formatNumber(max, locale) }) : undefined;
  };
  const missing = (Object.keys(errors) as RoiField[]).filter((field) => errors[field]);
  const show = (next: Tab) => {
    if (next === "result" && !inputs) {
      setShowAll(true);
      setView("form");
      say(t.roi.fixFields);
      scroll.current?.scrollTo({ y: 0, animated: false }); // the list of missing values is at the top
      return;
    }
    setView(next);
    scroll.current?.scrollTo({ y: 0, animated: false });
  };
  const save = () => {
    if (!inputs || !results) return show("result");
    settle();
    store.saveResult(project.id, "roi", { draft: form, inputs, result: results, modelVersion: ROI_MODEL_VERSION });
    say(t.common.saved);
  };
  /** The old result stays as it was calculated; the new model works on a copy. */
  const recalculate = () => {
    if (!saved) return;
    const id = store.duplicate(project.id, fill(t.roi.copyName, { name: project.name }));
    store.saveResult(id, "roi", { draft: records.roi?.draft, inputs: saved.inputs, result: calculateScenarios(saved.inputs), modelVersion: ROI_MODEL_VERSION });
    router.push(`/project/${id}/roi`);
  };
  const origin = (field: RoiField | "description") => (form.origin[field] ? (form.origin[field] === "team" ? t.roi.fromTeam : t.roi.fromFinder) : undefined);

  return (
    <Screen
      testID="roi-screen"
      scrollRef={scroll}
      footer={view === "form" ? <Button title={t.common.seeResult} onPress={() => show("result")} testID="roi-see" /> : view === "result" && !current ? <Button title={t.roi.save} onPress={save} testID="roi-save" /> : <Button title={t.export.title} icon="share" onPress={() => router.push(`/project/${project.id}/export`)} testID="roi-share" />}
    >
      <Stack.Screen options={{ title: t.tools.items.roi.title }} />
      <Segments
        label={t.tools.items.roi.title}
        value={view}
        onChange={show}
        testID="roi-view"
        options={[{ value: "form", title: t.common.values }, { value: "result", title: c.roi.result.title }, ...(saved && !current ? [{ value: "saved" as const, title: t.roi.savedTitle }] : [])]}
      />
      {saved && saved.modelVersion !== ROI_MODEL_VERSION ? (
        <Notice tone="warning" action={<Button kind="plain" title={t.roi.recalcCopy} onPress={recalculate} />}>{fill(t.roi.oldModel, { old: saved.modelVersion, current: ROI_MODEL_VERSION })}</Notice>
      ) : saved && !current && view !== "saved" ? <Notice tone="warning">{t.roi.outdated}</Notice> : null}

      {view === "form" ? (
        <>
          {showAll && !inputs ? (
            <View testID="roi-missing" style={{ gap: space.s }}>
              <Notice tone="warning">{t.roi.fixFields}</Notice>
              <Bullets items={missing.map((field) => c.roi.fields[field].label)} />
            </View>
          ) : null}
          <Txt tone="muted">{c.roi.lead}</Txt>
          <Field label={c.roi.description.label} hint={t.common.optional} placeholder={c.roi.description.placeholder} note={origin("description")} value={form.description} maxLength={120} testID="roi-description" onChangeText={(text) => update((f) => ({ ...f, description: text, origin: { ...f.origin, description: undefined } }))} />
          {GROUPS.map((group) => (
            <Section key={group.key} title={c.roi.sections[group.key].title} text={c.roi.sections[group.key].text}>
              {group.fields.map((field) => (
                <Field
                  key={field}
                  label={c.roi.fields[field].label}
                  hint={c.roi.fields[field].hint}
                  unit={c.roi.fields[field].unit}
                  note={origin(field)}
                  error={error(field)}
                  value={form.values[field] ?? ""}
                  keyboardType={ROI_BOUNDS[field].integer ? "number-pad" : "decimal-pad"}
                  maxLength={12}
                  testID={`roi-${field}`}
                  onChangeText={(text) => update((f) => editField(f, field, text))}
                  onBlur={() => setTouched((x) => ({ ...x, [field]: true }))}
                />
              ))}
            </Section>
          ))}
          <Section title={c.roi.sections.realisation.title} text={c.roi.sections.realisation.text}>
            <Choice legend={c.roi.fields.horizon.label} hint={c.roi.fields.horizon.hint} error={error("horizon")} testID="roi-horizon" value={form.values.horizon} onChange={(v) => update((f) => editField(f, "horizon", v))} options={HORIZONS.map((n) => ({ value: String(n), title: fill(c.roi.horizonOption, { n }) }))} />
            <Choice legend={c.roi.fields.realization.label} hint={c.roi.fields.realization.hint} error={error("realization")} testID="roi-realization" value={form.values.realization} onChange={(v) => update((f) => editField(f, "realization", v))} options={REALIZATION_OPTIONS.map((n) => ({ value: String(n), title: c.roi.realizationOptions[n] }))} />
          </Section>
          <Txt v="small" tone="muted">{t.common.draftSaved}</Txt>
        </>
      ) : null}
      {view === "result" && inputs && results ? (
        <>
          {current ? <Notice tone="success">{fill(t.project.savedAt, { date: formatDate(saved!.savedAt, locale) })}</Notice> : null}
          <RoiResultView inputs={inputs} results={results} modelVersion={ROI_MODEL_VERSION} action={<AddToEnquiry project={project} records={records} tool="roi" draft={form} hint={t.enquiry.addRoi} />} />
        </>
      ) : null}
      {view === "result" && !inputs ? <Notice tone="warning">{t.roi.fixFields}</Notice> : null}
      {view === "saved" && saved ? (
        <>
          <Notice>{fill(t.project.savedAt, { date: formatDate(saved.savedAt, locale) })}</Notice>
          <RoiResultView inputs={saved.inputs} results={saved.result} modelVersion={saved.modelVersion} />
        </>
      ) : null}
    </Screen>
  );
});
