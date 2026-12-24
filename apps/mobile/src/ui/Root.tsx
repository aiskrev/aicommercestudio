import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import * as SystemUI from "expo-system-ui";
import { type ReactNode, useEffect } from "react";
import { SafeAreaProvider } from "react-native-safe-area-context";

import type { Store } from "@/data/projects";
import { AppProvider, useApp } from "@/ui/app-context";
import { Toast } from "@/ui/kit";

export function Root({ store, children }: { store: Store; children: ReactNode }) {
  return (
    <SafeAreaProvider>
      <AppProvider store={store}>{children}</AppProvider>
    </SafeAreaProvider>
  );
}

export function Navigation() {
  const { colors, isDark, reduceMotion, t } = useApp();
  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(colors.page);
    SplashScreen.hide();
  }, [colors.page]);
  return (
    <>
      <StatusBar style={isDark ? "light" : "dark"} />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.card },
          headerTintColor: colors.text,
          headerTitleStyle: { fontSize: 18, fontWeight: "600" },
          headerBackTitle: t.common.back,
          headerShadowVisible: false,
          contentStyle: { backgroundColor: colors.page },
          animation: reduceMotion ? "none" : "default",
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      </Stack>
      <Toast />
    </>
  );
}
