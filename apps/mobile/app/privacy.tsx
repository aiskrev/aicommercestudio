import { Stack, useRouter } from "expo-router";

import { useApp } from "@/ui/app-context";
import { LinkRow, Screen, Section } from "@/ui/kit";
import { openExternal, siteUrl } from "@/ui/links";

export default function Privacy() {
  const { t, locale } = useApp();
  const router = useRouter();
  return (
    <Screen testID="privacy">
      <Stack.Screen options={{ title: t.privacy.title }} />
      {t.privacy.sections.map((s) => <Section key={s.h} title={s.h} text={s.p} />)}
      <LinkRow title={t.privacy.offlineCopy} onPress={() => router.push("/policy")} testID="open-policy" />
      <LinkRow title={t.privacy.policy} external onPress={() => void openExternal(siteUrl("privacy", locale))} />
      <LinkRow icon="settings" title={t.settings.title} onPress={() => router.push("/settings")} />
    </Screen>
  );
}
