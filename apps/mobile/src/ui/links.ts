import * as Clipboard from "expo-clipboard";
import { Linking } from "react-native";

import { type Locale, fill, publicData } from "@/core/content";
import { appConfig } from "@/data/config";
import { useApp } from "@/ui/app-context";

export const siteUrl = (path: keyof typeof publicData.paths, locale: Locale) => `${appConfig.siteUrl}${publicData.paths[path][locale]}`;

/** Opens the browser, dialler or mail app. False when the phone has none. */
export async function openExternal(url: string): Promise<boolean> {
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}

/** For a tap: when no app can open the link (no Mail app, no dialler), its value is copied and the user is told. */
export function useExternal(): (url: string) => void {
  const { t, say } = useApp();
  return (url) => void openExternal(url).then(async (opened) => {
    if (opened) return;
    const value = url.replace(/^(tel|mailto):/, "");
    await Clipboard.setStringAsync(value);
    say(fill(t.common.linkCopied, { value }));
  });
}
