import { useRouter } from "expo-router";

import { useApp } from "@/ui/app-context";
import { LinkRow, Screen, Txt } from "@/ui/kit";
import { TOOL_PAGES } from "@/features/projects/tools";

export default function Tools() {
  const { t } = useApp();
  const router = useRouter();
  return (
    <Screen tabs testID="tools">
      <Txt tone="muted">{t.tools.lead}</Txt>
      {TOOL_PAGES.map(({ key, icon }) => (
        <LinkRow key={key} icon={icon} title={t.tools.items[key].title} text={t.tools.items[key].solves} onPress={() => (key === "library" ? router.push("/agents") : router.push(`/tool/${key}`))} testID={`tool-${key}`} />
      ))}
      <Txt v="small" tone="muted">{t.tools.rules}</Txt>
    </Screen>
  );
}
