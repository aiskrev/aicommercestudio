import * as SplashScreen from "expo-splash-screen";
import { useEffect, useState } from "react";

import { type OpenCode, OpenError, deleteLocalDatabase, openStore } from "@/data/open";
import type { Store } from "@/data/projects";
import { clearExports } from "@/features/export/files";
import { Navigation, Root } from "@/ui/Root";
import { StartupError } from "@/ui/StartupError";

void SplashScreen.preventAutoHideAsync();

type Opened = { store: Store } | { code: OpenCode | "OTHER" };
function open(): Opened {
  try {
    return { store: openStore() };
  } catch (error) {
    // Only the code is shown and nothing is logged: a database error may quote stored text.
    return { code: error instanceof OpenError ? error.code : "OTHER" };
  }
}

export default function RootLayout() {
  const [opened, setOpened] = useState(open);
  const failed = !("store" in opened);
  useEffect(() => {
    clearExports();
  }, []);
  useEffect(() => {
    if (failed) SplashScreen.hide();
  }, [failed]);

  if (!("store" in opened)) {
    return (
      <StartupError
        code={opened.code}
        onRetry={() => setOpened(open())}
        onReset={() => void deleteLocalDatabase().then(() => setOpened(open()))}
      />
    );
  }
  return (
    <Root store={opened.store}>
      <Navigation />
    </Root>
  );
}
