import { Stack } from "expo-router";

import { publicData } from "@/core/content";
import type { ServiceKey } from "@/core/generated/types";
import { useApp } from "@/ui/app-context";
import { Bullets, Disclosure, Notice, Screen, Txt } from "@/ui/kit";
import { ServiceLinks } from "@/ui/ServiceLinks";

export default function Packages() {
  const { t, c } = useApp();
  const x = c.packages;
  return (
    <Screen testID="packages">
      <Stack.Screen options={{ title: t.studio.packages }} />
      <Txt v="title">{x.title}</Txt>
      <Txt tone="muted">{x.lead}</Txt>
      <Notice>{x.labels.priceOnQuote}</Notice>
      {publicData.packages.map((p) => {
        const item = x.items[p.key as keyof typeof x.items];
        return (
          <Disclosure key={p.key} title={item.name} testID={`package-${p.key}`}>
            <Txt v="small" tone="brand">{x.delivery[p.delivery as keyof typeof x.delivery]}</Txt>
            <Txt v="label">{x.labels.audience}</Txt><Txt tone="secondary">{item.audience}</Txt>
            <Txt v="label">{x.labels.objective}</Txt><Txt tone="secondary">{item.objective}</Txt>
            <Txt v="label">{x.labels.includes}</Txt><Bullets items={item.includes} />
            <Txt v="label">{x.labels.excludes}</Txt><Bullets items={item.excludes} />
            <Txt v="label">{x.labels.prerequisites}</Txt><Bullets items={item.prerequisites} />
            <ServiceLinks title="" keys={[p.service as ServiceKey]} />
          </Disclosure>
        );
      })}
    </Screen>
  );
}
