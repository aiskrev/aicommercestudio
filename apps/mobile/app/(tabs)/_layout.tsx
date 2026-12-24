import { Tabs, useRouter } from "expo-router";

import { Icon, type AppIcon } from "@/ui/Icon";
import { useApp } from "@/ui/app-context";
import { IconButton } from "@/ui/kit";

export default function TabLayout() {
  const { colors, t } = useApp();
  const router = useRouter();
  const tab = (title: string, icon: AppIcon, testID: string) => ({ title, tabBarButtonTestID: testID, tabBarIcon: ({ color, size }: { color: unknown; size: number }) => <Icon name={icon} color={String(color)} size={size} /> });
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.card },
        headerTintColor: colors.text,
        headerTitleStyle: { fontSize: 18, fontWeight: "600" },
        headerShadowVisible: false,
        sceneStyle: { backgroundColor: colors.page },
        tabBarActiveTintColor: colors.brand,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.card, borderTopColor: colors.line },
        tabBarLabelStyle: { fontSize: 11, fontWeight: "600" }, tabBarItemStyle: { paddingHorizontal: 0 },
      }}
    >
      <Tabs.Screen name="index" options={{ ...tab(t.tabs.home, "home", "tab-home"), headerTitle: "A.I. Commerce Studio", headerRight: () => <IconButton icon="settings" label={t.settings.title} onPress={() => router.push("/settings")} testID="header-settings" /> }} />
      <Tabs.Screen name="tools" options={tab(t.tabs.tools, "gauge", "tab-tools")} />
      <Tabs.Screen name="projects" options={tab(t.tabs.projects, "layers", "tab-projects")} />
      <Tabs.Screen name="studio" options={tab(t.tabs.studio, "building", "tab-studio")} />
    </Tabs>
  );
}
