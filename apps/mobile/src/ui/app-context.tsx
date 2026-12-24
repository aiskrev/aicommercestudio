import { getLocales } from "expo-localization";
import { type ReactNode, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AccessibilityInfo, useColorScheme } from "react-native";

import { type Locale, type SiteContent, siteContent } from "@/core/content";
import type { Project, Store, ToolKey, ToolRecord } from "@/data/projects";
import { type UiText, uiText } from "@/i18n";
import { type Palette, type ThemeChoice, dark, light } from "@/ui/theme";

interface AppContext {
  store: Store;
  version: number;
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: UiText;
  c: SiteContent;
  theme: ThemeChoice;
  setTheme: (theme: ThemeChoice) => void;
  colors: Palette;
  isDark: boolean;
  reduceMotion: boolean;
  toast: string | null;
  say: (message: string) => void;
}
const Context = createContext<AppContext | null>(null);

const isLocale = (value: string | null): value is Locale => value === "bg" || value === "en";
const isTheme = (value: string | null): value is ThemeChoice => value === "system" || value === "light" || value === "dark";
/** Bulgarian for a Bulgarian phone, English for every other language. */
const systemLocale = (): Locale => (getLocales()[0]?.languageCode === "bg" ? "bg" : "en");

export function AppProvider({ store, children }: { store: Store; children: ReactNode }) {
  const version = useSyncExternalStore(store.subscribe, store.version);
  const system = useColorScheme();
  const [reduceMotion, setReduceMotion] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduceMotion);
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotion);
    return () => {
      subscription.remove();
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const say = useCallback((message: string) => {
    if (timer.current) clearTimeout(timer.current);
    setToast(message);
    AccessibilityInfo.announceForAccessibility(message);
    timer.current = setTimeout(() => setToast(null), 3500);
  }, []);

  const storedLocale = store.setting("locale");
  const locale = isLocale(storedLocale) ? storedLocale : systemLocale();
  const storedTheme = store.setting("theme");
  const theme = isTheme(storedTheme) ? storedTheme : "system";
  const isDark = theme === "system" ? system === "dark" : theme === "dark";

  const value = useMemo<AppContext>(
    () => ({
      store, version, locale, theme, isDark, reduceMotion, toast, say,
      setLocale: (next) => store.setSetting("locale", next),
      setTheme: (next) => store.setSetting("theme", next),
      t: uiText(locale),
      c: siteContent(locale),
      colors: isDark ? dark : light,
    }),
    [store, version, locale, theme, isDark, reduceMotion, toast, say],
  );
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useApp(): AppContext {
  const value = useContext(Context);
  if (!value) throw new Error("useApp needs AppProvider");
  return value;
}

/** A project with its results; null when it no longer exists. Re-read after every change. */
export function useProject(id: string | undefined): { project: Project; records: Partial<Record<ToolKey, ToolRecord>> } | null {
  const { store, version } = useApp();
  return useMemo(() => {
    const project = id ? store.get(id) : null;
    return project ? { project, records: store.records(project.id) } : null;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `version` says the data changed
  }, [store, version, id]);
}
