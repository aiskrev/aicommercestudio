import * as SplashScreen from "expo-splash-screen";
import { useEffect, useState } from "react";

import { NewerSchemaError } from "@/data/db";
import { deleteLocalDatabase, openStore } from "@/data/open";
import type { Store } from "@/data/projects";
import { clearExports } from "@/features/export/files";
import { Navigation, Root } from "@/ui/Root";
import { StartupError } from "@/ui/StartupError";

void SplashScreen.preventAutoHideAsync();

type Opened = { store: Store } | { newer: boolean };
function open(): Opened {
  try {
    return { store: openStore() };
  } catch (error) {
    // No details are logged: a database error may quote stored text.
    return { newer: error instanceof NewerSchemaError };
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
        newer={opened.newer}
        onRetry={() => setOpened(open())}
        onReset={() => {
          deleteLocalDatabase();
          setOpened(open());
        }}
      />
    );
  }
  return (
    <Root store={opened.store}>
      <Navigation />
    </Root>
  );
}
