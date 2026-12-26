import * as Clipboard from "expo-clipboard";
import { Stack, useRouter } from "expo-router";
import { Share, View } from "react-native";

import { fill } from "@/core/content";
import { EMPTY_BRIEF, differs, factText, isEmptyBrief, isOutdated, toBriefPayload, withAmounts, withFact, withItem, withoutItem } from "@/core/generated/project-brief";
import { appConfig } from "@/data/config";
import { briefSpec, changeBrief, hasAmounts, lineText, toEnquiryBrief } from "@/features/enquiry/brief";
import { currentItem, isEnquiryTool } from "@/features/enquiry/facts";
import { buildSections, toText } from "@/features/export/document";
import { useApp } from "@/ui/app-context";
import { confirm } from "@/ui/dialogs";
import { Button, Buttons, Card, Choice, Disclosure, Empty, Notice, Screen, Section, Txt } from "@/ui/kit";
import { NotFound, withProject } from "@/ui/with-project";

const toggle = (list: string[], key: string) => (list.includes(key) ? list.filter((k) => k !== key) : [...list, key]);

/** Review of the chosen results. Copying, sharing and attaching each need their own tap. */
export default withProject(function Enquiry({ project, records }) {
  const { store, t, locale, say } = useApp();
  const router = useRouter();
  const e = t.enquiry;
  const brief = toEnquiryBrief(records.enquiry);
  if (!appConfig.projectBrief) return <NotFound />;
  const change = (next: Parameters<typeof changeBrief>[2]) => changeBrief(store, project.id, next);

  if (isEmptyBrief(brief)) {
    return (
      <Screen testID="enquiry">
        <Stack.Screen options={{ title: e.title }} />
        <Empty title={e.emptyTitle} text={e.empty} action={<Button title={e.toResults} onPress={() => router.dismissTo(`/project/${project.id}`)} testID="enquiry-to-results" />} />
      </Screen>
    );
  }

  const sendable = toBriefPayload(brief, briefSpec, locale) !== null;
  const included = hasAmounts(brief, true);
  const text = () => toText(buildSections(project, records, locale).filter((s) => s.key === "enquiry"), { project, locale, appVersion: appConfig.version, now: Date.now() });
  const copy = async () => {
    await Clipboard.setStringAsync(text());
    say(e.copied);
  };
  const share = async () => {
    try {
      await Share.share({ title: project.name, message: text() });
    } catch {
      say(t.export.unavailable);
    }
  };
  const options = (list: Record<string, { bg: string; en: string }>) => Object.entries(list).map(([value, names]) => ({ value, title: names[locale] }));

  return (
    <Screen
      testID="enquiry"
      footer={
        sendable ? (
          <Buttons>
            <Button icon="mail" title={e.attach} hint={e.attachHint} onPress={() => router.push({ pathname: "/project/[id]/quote", params: { id: project.id, brief: "1" } })} testID="enquiry-attach" />
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Button kind="secondary" title={t.export.shareText} onPress={share} style={{ flex: 1 }} testID="enquiry-share" />
              <Button kind="secondary" title={t.export.copy} onPress={copy} style={{ flex: 1 }} testID="enquiry-copy" />
            </View>
          </Buttons>
        ) : <Txt tone="muted">{e.nothing}</Txt>
      }
    >
      <Stack.Screen options={{ title: e.title }} />
      <Txt tone="muted">{e.lead}</Txt>
      <Notice>{e.notOffer}</Notice>

      {brief.items.length > 0 ? (
        <Section title={e.results} text={e.resultsText}>
          {hasAmounts(brief, false) ? <Button kind="secondary" title={included ? e.amountsOut : e.amountsIn} onPress={() => change((b) => withAmounts(b, briefSpec, !included))} testID="enquiry-amounts" /> : null}
          {brief.items.map((item) => {
            const rules = briefSpec.tools[item.tool];
            const title = rules.title[locale];
            const live = isEnquiryTool(item.tool) ? currentItem(item.tool, records[item.tool]?.draft) : null;
            const outdated = isOutdated(briefSpec, item);
            return (
              <Card key={item.tool} testID={`enquiry-item-${item.tool}`}>
                <Txt v="subheading">{title}</Txt>
                {live && (outdated || differs(item, live)) ? (
                  <Notice tone="warning" action={<Button kind="plain" title={e.update} onPress={() => change((b) => withItem(b, live))} testID={`enquiry-update-${item.tool}`} />}>{outdated ? e.outdated : e.changed}</Notice>
                ) : outdated ? <Notice tone="warning">{e.outdated}</Notice> : null}
                <Choice
                  multi
                  value={Object.keys(item.facts).filter((key) => !item.facts[key].off)}
                  onChange={(key) => change((b) => withFact(b, item.tool, key, Boolean(item.facts[key].off)))}
                  options={Object.entries(item.facts).map(([key, fact]) => ({
                    value: key,
                    title: rules.facts[key].label[locale],
                    text: lineText({ key, label: "", value: factText(rules.facts[key], fact.value, locale), origin: fact.origin }, locale),
                  }))}
                  testID={`fact-${item.tool}`}
                />
                <Button kind="plain" icon="pen" title={e.openTool} onPress={() => router.push((item.tool === "agents" ? "/agents" : `/project/${project.id}/${item.tool}`) as never)} />
                <Button kind="plain" icon="trash" title={fill(e.remove, { title })} onPress={() => change((b) => withoutItem(b, item.tool))} testID={`enquiry-remove-${item.tool}`} />
              </Card>
            );
          })}
        </Section>
      ) : null}

      <Section title={e.wishes} text={e.wishesText}>
        <Disclosure title={e.goal} testID="enquiry-goal-open">
          <Choice value={brief.goal} onChange={(goal) => change((b) => ({ ...b, goal: b.goal === goal ? undefined : goal }))} options={options(briefSpec.goals)} testID="enquiry-goal" />
        </Disclosure>
        <Disclosure title={e.nextStep}>
          <Choice value={brief.nextStep} onChange={(nextStep) => change((b) => ({ ...b, nextStep: b.nextStep === nextStep ? undefined : nextStep }))} options={options(briefSpec.nextSteps)} testID="enquiry-next" />
        </Disclosure>
        <Disclosure title={e.constraints}>
          <Choice multi value={brief.constraints} onChange={(key) => change((b) => ({ ...b, constraints: toggle(b.constraints, key) }))} options={options(briefSpec.constraints)} testID="enquiry-constraint" />
        </Disclosure>
        <Disclosure title={e.questions}>
          <Choice multi value={brief.questions} onChange={(key) => change((b) => ({ ...b, questions: toggle(b.questions, key) }))} options={options(briefSpec.questions)} testID="enquiry-question" />
        </Disclosure>
      </Section>

      <Button
        kind="plain"
        icon="trash"
        title={e.clear}
        onPress={() => confirm({ title: e.clearTitle, text: e.clearText, ok: e.clear, cancel: t.common.cancel, destructive: true, onOk: () => change(() => EMPTY_BRIEF) })}
        testID="enquiry-clear"
      />
      <Txt v="small" tone="muted">{e.storage}</Txt>
    </Screen>
  );
});
