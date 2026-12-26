import * as Clipboard from "expo-clipboard";

import { publicData } from "@/core/content";
import { appConfig } from "@/data/config";
import { useApp } from "@/ui/app-context";
import { Button, LinkRow } from "@/ui/kit";
import { useExternal } from "@/ui/links";

/** The studio by phone or email, for when a request cannot be sent. `message` can be copied and used there. */
export function HumanContact({ message }: { message?: string }) {
  const { t, say } = useApp();
  const external = useExternal();
  const copy = async () => {
    await Clipboard.setStringAsync(message!);
    say(t.export.copied);
  };
  return (
    <>
      <LinkRow icon="phone" title={t.studio.call} text={publicData.company.phoneDisplay} external onPress={() => external(`tel:${publicData.company.phoneE164}`)} testID="human-phone" />
      <LinkRow icon="mail" title={t.studio.email} text={appConfig.contactEmail} external onPress={() => external(`mailto:${appConfig.contactEmail}`)} testID="human-email" />
      {message ? <Button kind="secondary" icon="copy" title={t.export.copy} onPress={copy} testID="human-copy" /> : null}
    </>
  );
}
