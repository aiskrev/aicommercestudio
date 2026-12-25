import { useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View, useColorScheme } from "react-native";
import { getLocales } from "expo-localization";

import type { OpenCode } from "@/data/open";
import { fill } from "@/core/content";
import { uiText } from "@/i18n";
import { dark, light } from "@/ui/theme";

/** Shown when the local file cannot be opened. It does not use the store, because there is none. */
export function StartupError({ code, onRetry, onReset }: { code: OpenCode | "OTHER"; onRetry: () => void; onReset: () => void }) {
  const colors = useColorScheme() === "light" ? light : dark;
  const [locale] = useState(() => (getLocales()[0]?.languageCode === "bg" ? "bg" as const : "en" as const));
  const t = uiText(locale);
  const newer = code === "DB-NEWER";
  const text = newer ? t.startup.newer : code === "KEY-MISSING" ? t.startup.noKey : t.startup.text;
  const reset = () => Alert.alert(t.settings.clearTitle, t.settings.clearText, [{ text: t.common.cancel, style: "cancel" }, { text: t.startup.reset, style: "destructive", onPress: onReset }]);
  return (
    <View style={[s.page, { backgroundColor: colors.page }]} testID="startup-error">
      <Text accessibilityRole="header" style={[s.title, { color: colors.text }]}>{t.startup.title}</Text>
      <Text style={[s.text, { color: colors.secondary }]}>{text}</Text>
      <Text selectable style={[s.text, { color: colors.secondary }]} testID="startup-code">{fill(t.startup.code, { code })}</Text>
      <Pressable accessibilityRole="button" onPress={onRetry} style={[s.button, { backgroundColor: colors.fill }]}><Text style={[s.label, { color: colors.onFill }]}>{t.startup.retry}</Text></Pressable>
      {/* A newer file is healthy: updating the app opens it, so deleting is not offered. */}
      {newer ? null : <Pressable accessibilityRole="button" onPress={reset} style={[s.button, { borderColor: colors.danger, borderWidth: 1 }]}><Text style={[s.label, { color: colors.danger }]}>{t.startup.reset}</Text></Pressable>}
    </View>
  );
}
const s = StyleSheet.create({
  page: { flex: 1, justifyContent: "center", padding: 24, gap: 16 },
  title: { fontSize: 24, fontWeight: "700" },
  text: { fontSize: 16, lineHeight: 23 },
  button: { minHeight: 48, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  label: { fontSize: 16, fontWeight: "600" },
});
