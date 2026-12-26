import { Stack, useRouter } from "expo-router";

import { appConfig } from "@/data/config";
import { useApp } from "@/ui/app-context";
import { LinkRow, Screen, Section } from "@/ui/kit";
import { siteUrl, useExternal } from "@/ui/links";

export default function Privacy() {
  const { t, locale } = useApp();
  const router = useRouter();
  const external = useExternal();
  return (
    <Screen testID="privacy">
      <Stack.Screen options={{ title: t.privacy.title }} />
      {t.privacy.sections.map((s) => <Section key={s.h} title={s.h} text={s.p} />)}
      {appConfig.projectBrief ? <Section title={t.enquiry.privacy.h} text={t.enquiry.privacy.p} testID="privacy-brief" /> : null}
      <LinkRow title={t.privacy.offlineCopy} onPress={() => router.push("/policy")} testID="open-policy" />
      <LinkRow title={t.privacy.policy} external onPress={() => external(siteUrl("privacy", locale))} />
      <LinkRow icon="settings" title={t.settings.title} onPress={() => router.push("/settings")} />
    </Screen>
  );
}
