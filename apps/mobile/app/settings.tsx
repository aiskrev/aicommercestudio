import { Stack, useRouter } from "expo-router";

import { fill } from "@/core/content";
import { clearExports } from "@/features/export/files";
import { useApp } from "@/ui/app-context";
import { confirm } from "@/ui/dialogs";
import { Button, LinkRow, Screen, Section, Segments, Txt } from "@/ui/kit";

export default function Settings() {
  const { store, t, locale, setLocale, theme, setTheme, say } = useApp();
  const router = useRouter();
  const s = t.settings;
  const count = store.list().length + store.list({ archived: true }).length;
  const clear = () =>
    confirm({
      title: s.clearTitle,
      text: s.clearText,
      ok: t.common.delete,
      cancel: t.common.cancel,
      destructive: true,
      onOk: () => {
        // Close every project screen first, so none can write its draft back.
        router.dismissTo("/");
        store.clearProjects();
        clearExports();
        say(s.cleared);
      },
    });
  return (
    <Screen testID="settings">
      <Stack.Screen options={{ title: s.title }} />
      <Section title={s.language}><Segments label={s.language} value={locale} onChange={setLocale} options={[{ value: "bg", title: "Български" }, { value: "en", title: "English" }]} testID="language" /></Section>
      <Section title={s.theme}><Segments label={s.theme} value={theme} onChange={setTheme} options={(["system", "light", "dark"] as const).map((v) => ({ value: v, title: s.themes[v] }))} testID="theme" /></Section>
      <Section title={s.data} text={s.dataText}>
        <Txt testID="project-count">{fill(s.count, { n: count })}</Txt>
        <LinkRow icon="shield" title={t.privacy.title} onPress={() => router.push("/privacy")} />
        <Button kind="danger" title={s.clear} disabled={count === 0} onPress={clear} testID="clear-all" />
      </Section>
    </Screen>
  );
}
