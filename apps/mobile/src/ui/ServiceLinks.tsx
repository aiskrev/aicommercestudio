import { useRouter } from "expo-router";

import { service } from "@/core/content";
import type { ServiceKey } from "@/core/generated/types";
import { useApp } from "@/ui/app-context";
import { LinkRow, Section } from "@/ui/kit";

export function ServiceLinks({ title, keys }: { title: string; keys: readonly ServiceKey[] }) {
  const { locale } = useApp();
  const router = useRouter();
  if (keys.length === 0) return null;
  return <Section title={title}>{keys.map((key) => <LinkRow key={key} title={service(locale, key).shortTitle} text={service(locale, key).summary} onPress={() => router.push(`/service/${key}`)} />)}</Section>;
}
