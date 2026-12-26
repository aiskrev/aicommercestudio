import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import type { ComponentType } from "react";

import type { Project, ToolKey, ToolRecord } from "@/data/projects";
import { useApp, useProject } from "@/ui/app-context";
import { ContactLinks } from "@/ui/ContactLinks";
import { Button, Empty, Screen } from "@/ui/kit";

export interface ProjectProps { project: Project; records: Partial<Record<ToolKey, ToolRecord>> }

export function NotFound() {
  const { t } = useApp();
  const router = useRouter();
  return (
    <Screen testID="not-found">
      <Stack.Screen options={{ title: t.common.notFoundTitle }} />
      <Empty title={t.common.notFoundTitle} text={t.common.notFoundText} action={<Button title={t.common.toHome} onPress={() => router.dismissTo("/")} />} />
      <ContactLinks />
    </Screen>
  );
}

/** Opens a screen for the project in the route; a deleted or invented id gets a clear message. */
export function withProject(View: ComponentType<ProjectProps>) {
  return function ProjectRoute() {
    const { id } = useLocalSearchParams<{ id: string }>();
    const found = useProject(typeof id === "string" ? id : undefined);
    return found ? <View key={found.project.id} {...found} /> : <NotFound />;
  };
}
