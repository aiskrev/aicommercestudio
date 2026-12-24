import { useRouter } from "expo-router";
import { Platform } from "react-native";

import { fill, publicData, service, serviceKeys } from "@/core/content";
import { appConfig } from "@/data/config";
import { useApp } from "@/ui/app-context";
import { LinkRow, Notice, Screen, Section, Txt } from "@/ui/kit";
import { openExternal, siteUrl } from "@/ui/links";

export default function Studio() {
  const { t, c, locale } = useApp();
  const router = useRouter();
  const s = t.studio;
  return (
    <Screen tabs testID="studio">
      <Txt v="heading">{c.about.title}</Txt>
      <Txt tone="muted">{c.about.lead}</Txt>
      <LinkRow icon="layers" title={s.packages} onPress={() => router.push("/studio/packages")} testID="studio-packages" />
      <LinkRow icon="workflow" title={s.process} onPress={() => router.push("/studio/process")} testID="studio-process" />
      <LinkRow icon="building" title={s.about} onPress={() => router.push("/studio/about")} testID="studio-about" />
      <Section title={s.contact}>
        <LinkRow icon="phone" title={s.call} text={publicData.company.phoneDisplay} external onPress={() => void openExternal(`tel:${publicData.company.phoneE164}`)} testID="contact-phone" />
        <LinkRow icon="mail" title={s.email} text={appConfig.contactEmail} external onPress={() => void openExternal(`mailto:${appConfig.contactEmail}`)} testID="contact-email" />
        <LinkRow icon="globe" title={s.form} external onPress={() => void openExternal(siteUrl("contact", locale))} testID="contact-form" />
      </Section>
      <Section title={s.services} text={fill(s.catalogue, { version: appConfig.version })}>
        {serviceKeys.map((key) => <LinkRow key={key} title={service(locale, key).shortTitle} text={service(locale, key).summary} onPress={() => router.push(`/service/${key}`)} testID={`service-${key}`} />)}
      </Section>
      <Section title={s.app}>
        <LinkRow icon="settings" title={t.settings.title} onPress={() => router.push("/settings")} testID="open-settings" />
        <LinkRow icon="shield" title={s.privacy} onPress={() => router.push("/privacy")} testID="open-privacy" />
        <LinkRow icon="globe" title={s.website} external onPress={() => void openExternal(siteUrl("home", locale))} />
        {appConfig.siteDownload && Platform.OS === "android" ? <LinkRow icon="refresh" title={s.update} external onPress={() => void openExternal(siteUrl("app", locale))} testID="check-update" /> : null}
      </Section>
      {appConfig.variant === "production" ? null : <Notice tone="warning">{`${s.testBuild}: ${appConfig.variant}`}</Notice>}
      <Txt v="small" tone="muted">{fill(s.version, { version: appConfig.version, build: appConfig.build })}</Txt>
    </Screen>
  );
}
