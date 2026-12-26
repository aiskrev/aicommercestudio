import { publicData } from "@/core/content";
import { appConfig } from "@/data/config";
import { useApp } from "@/ui/app-context";
import { LinkRow, Section } from "@/ui/kit";
import { siteUrl, useExternal } from "@/ui/links";

/** The studio's phone, e-mail and enquiry form: a person to ask, also when the screen that was wanted does not exist. */
export function ContactLinks() {
  const { t, locale } = useApp();
  const external = useExternal();
  const s = t.studio;
  return (
    <Section title={s.contact}>
      <LinkRow icon="phone" title={s.call} text={publicData.company.phoneDisplay} external onPress={() => external(`tel:${publicData.company.phoneE164}`)} testID="contact-phone" />
      <LinkRow icon="mail" title={s.email} text={appConfig.contactEmail} external onPress={() => external(`mailto:${appConfig.contactEmail}`)} testID="contact-email" />
      <LinkRow icon="globe" title={s.form} external onPress={() => external(siteUrl("contact", locale))} testID="contact-form" />
    </Section>
  );
}
