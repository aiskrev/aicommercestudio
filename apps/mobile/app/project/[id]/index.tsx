import { Stack, useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";

import { fill, service, serviceKeys } from "@/core/content";
import { appConfig } from "@/data/config";
import type { ToolRecord } from "@/data/projects";
import { progress, toBrief } from "@/features/brief/model";
import { toEnquiryBrief } from "@/features/enquiry/brief";
import { ProjectActions } from "@/features/projects/ProjectActions";
import { TOOL_PAGES } from "@/features/projects/tools";
import { savedRoi } from "@/features/roi/model";
import { toSent } from "@/features/quote/record";
import { formatDate, formatEur } from "@/lib/format";
import { useApp } from "@/ui/app-context";
import { Button, Buttons, Choice, Field, IconButton, LinkRow, Notice, Screen, Section, Txt, styles } from "@/ui/kit";
import { Sheet } from "@/ui/Sheet";
import { useDraft } from "@/ui/use-draft";
import { withProject } from "@/ui/with-project";

export default withProject(function Overview({ project, records }) {
  const { store, t, c, locale } = useApp();
  const router = useRouter();
  const [actions, setActions] = useState(false);
  const [adding, setAdding] = useState(false);
  const notes = useDraft(() => project.notes, (value) => store.saveNotes(project.id, value));
  const go = (screen: string) => () => router.push(`/project/${project.id}/${screen}` as never);
  const brief = progress(project.kind, toBrief(project.brief));
  const roi = savedRoi(records.roi);
  const sent = toSent(records.quote);
  const chosen = toEnquiryBrief(records.enquiry).items.length;
  const original = project.copiedFrom ? store.get(project.copiedFrom) : null;
  const status = (record?: ToolRecord) => (record?.savedAt ? fill(t.project.savedAt, { date: formatDate(record.savedAt, locale) }) : record ? t.project.draft : t.project.notStarted);
  const leave = () => (router.canGoBack() ? router.back() : router.replace("/"));

  return (
    <Screen testID="project">
      <Stack.Screen options={{ title: t.kinds[project.kind].title, headerRight: () => <IconButton icon="more" label={t.projects.actions} onPress={() => setActions(true)} testID="project-menu" /> }} />
      <Txt v="title" testID="project-title">{project.name}</Txt>
      {project.archived ? <Notice>{t.projects.archivedDone}</Notice> : null}
      {sent ? <Notice tone={sent.state === "unknown" ? "warning" : "success"}>{sent.state === "sent" ? fill(t.project.sent, { ref: sent.reference }) : sent.state === "received" ? t.project.sentReceived : t.project.sentUnknown}</Notice> : null}

      <LinkRow icon="fileText" title={t.project.brief} badge={brief.done > 0 ? fill(t.project.briefDone, { n: brief.done, total: brief.total }) : undefined} text={t.project.briefText} onPress={go("brief")} testID="open-brief" />
      <Section title={t.project.results}>
        {TOOL_PAGES.filter((tool) => tool.key !== "brief" && tool.key !== "library").map(({ key, icon }) => (
          <LinkRow
            key={key}
            icon={icon}
            title={t.tools.items[key].title}
            badge={key === "roi" && roi ? `${c.roi.result.netMonthly}: ${formatEur(roi.result.base.netMonthly, locale)}` : undefined}
            text={status(records[key as keyof typeof records])}
            onPress={go(key)}
            testID={`open-${key}`}
          />
        ))}
      </Section>

      {appConfig.projectBrief ? <LinkRow icon="clipboard" title={t.enquiry.open} badge={chosen > 0 ? fill(t.enquiry.count, { n: chosen }) : undefined} text={t.enquiry.openText} onPress={go("enquiry")} testID="open-enquiry" /> : null}

      <Section title={t.project.services}>
        {project.services.map((key) => (
          <View key={key} style={[styles.inline, { alignItems: "center" }]}>
            <View style={styles.grow}><LinkRow title={service(locale, key).shortTitle} onPress={() => router.push(`/service/${key}`)} /></View>
            <IconButton icon="close" label={fill(t.project.removeService, { name: service(locale, key).shortTitle })} onPress={() => store.setServices(project.id, project.services.filter((s) => s !== key))} />
          </View>
        ))}
        <Button kind="secondary" icon="plus" title={t.project.addService} onPress={() => setAdding(true)} testID="add-service" />
      </Section>

      <Field label={t.project.notes} hint={t.project.notesHint} multiline maxLength={4000} value={notes.value} onChangeText={(text) => notes.update(() => text)} testID="notes" />

      <Buttons>
        <Button icon="share" title={t.project.share} onPress={go("export")} testID="open-export" />
        <Button kind="secondary" icon="mail" title={t.project.quote} onPress={go("quote")} testID="open-quote" />
        <Button kind="secondary" icon="copy" title={t.projects.duplicate} onPress={() => setActions(true)} testID="project-more" />
        {roi ? <Button kind="plain" icon="swap" title={original ? t.project.compareOriginal : t.project.compare} onPress={() => router.push({ pathname: "/compare", params: original ? { a: original.id, b: project.id } : { a: project.id } })} testID="open-compare" /> : null}
      </Buttons>

      <Sheet title={t.project.addService} open={adding} onClose={() => setAdding(false)}>
        <Choice multi value={project.services} onChange={(key) => store.setServices(project.id, project.services.includes(key) ? project.services.filter((s) => s !== key) : [...project.services, key])} options={serviceKeys.map((key) => ({ value: key, title: service(locale, key).shortTitle }))} />
      </Sheet>
      {actions ? <ProjectActions project={project} onClose={() => setActions(false)} onDeleted={leave} /> : null}
    </Screen>
  );
});
