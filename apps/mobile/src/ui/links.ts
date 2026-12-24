import { Linking } from "react-native";

import { type Locale, publicData } from "@/core/content";
import { appConfig } from "@/data/config";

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
