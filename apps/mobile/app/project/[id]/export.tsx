import * as Clipboard from "expo-clipboard";
import { Stack } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Share, View } from "react-native";

import { appConfig } from "@/data/config";
import { type Block, type SectionKey, buildSections, defaultSelection, fileName, toHtml, toText } from "@/features/export/document";
import { clearExports, createPdf, sharePdf } from "@/features/export/files";
import { useApp } from "@/ui/app-context";
import { Bullets, Button, Buttons, Card, Choice, Empty, KeyValue, Notice, Screen, Section, Txt } from "@/ui/kit";
import { withProject } from "@/ui/with-project";

export default withProject(function Export({ project, records }) {
  const { t, locale, say } = useApp();
  const x = t.export;
  const sections = useMemo(() => buildSections(project, records, locale), [project, records, locale]);
  const [chosen, setChosen] = useState<SectionKey[]>(() => defaultSelection(sections));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => clearExports, []);

  const selected = sections.filter((s) => chosen.includes(s.key));
  const meta = () => ({ project, locale, appVersion: appConfig.version, now: Date.now() });
  const toggle = (key: SectionKey) => setChosen(chosen.includes(key) ? chosen.filter((k) => k !== key) : [...chosen, key]);
  const pdf = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const uri = await createPdf(toHtml(selected, meta()), fileName(project.name));
      if (!(await sharePdf(uri, project.name))) setError(x.unavailable);
    } catch {
      setError(x.failed);
    } finally {
      setBusy(false);
    }
  };
  const text = async () => {
    try {
      await Share.share({ title: project.name, message: toText(selected, meta()) });
    } catch {
      setError(x.unavailable);
    }
  };
  const copy = async () => {
    await Clipboard.setStringAsync(toText(selected, meta()));
    say(x.copied);
  };
  if (sections.length === 0) {
    return <Screen testID="export"><Stack.Screen options={{ title: x.title }} /><Empty title={x.title} text={x.nothingYet} /></Screen>;
  }
  return (
    <Screen
      testID="export"
      footer={
        selected.length === 0 ? <Txt tone="muted">{x.nothing}</Txt> : (
          <Buttons>
            <Button icon="share" title={busy ? x.creating : x.sharePdf} busy={busy} onPress={pdf} testID="share-pdf" />
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Button kind="secondary" title={x.shareText} onPress={text} style={{ flex: 1 }} testID="share-text" />
              <Button kind="secondary" title={x.copy} onPress={copy} style={{ flex: 1 }} testID="copy-text" />
            </View>
          </Buttons>
        )
      }
    >
      <Stack.Screen options={{ title: x.title }} />
      <Txt tone="muted">{x.note}</Txt>
      {error ? <Notice tone="danger">{error}</Notice> : null}
      <Choice multi legend={x.sections} value={chosen} onChange={toggle} options={sections.map((s) => ({ value: s.key, title: s.title }))} testID="section" />
      {chosen.includes("notes") ? <Notice tone="warning">{x.notesWarning}</Notice> : null}
      <Section title={x.preview}>
        {selected.map((s) => (
          <Card key={s.key}>
            <Txt v="subheading">{s.title}</Txt>
            {s.blocks.map((block, i) => <Preview key={i} block={block} />)}
          </Card>
        ))}
        <Txt v="small" tone="muted">{x.disclaimer}</Txt>
      </Section>
    </Screen>
  );
});

function Preview({ block }: { block: Block }) {
  if (block.type === "heading") return <Txt v="label">{block.text}</Txt>;
  if (block.type === "paragraph") return <Txt tone="secondary">{block.text}</Txt>;
  if (block.type === "list") return <Bullets items={block.items} />;
  return (
    <View style={{ gap: 8 }}>
      {block.rows.map((row) => (row.length === 2 ? <KeyValue key={row[0]} label={row[0]} value={row[1]} /> : (
        <View key={row[0]}>
          <Txt v="label">{row[0]}</Txt>
          {row.slice(1).map((cell, i) => <KeyValue key={i} label={block.head[i + 1]} value={cell} />)}
        </View>
      )))}
    </View>
  );
}
