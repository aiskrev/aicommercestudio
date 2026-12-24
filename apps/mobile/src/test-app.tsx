import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { fireEvent, renderRouter, screen } from "expo-router/testing-library";

import { migrate } from "@/data/db";
import { type Store, createStore } from "@/data/projects";
import { testDb } from "@/test-db";

/** The real screens over a real SQLite file. `restart` closes the file and opens it again, like a cold start. */
export const app = { store: null as unknown as Store, db: null as unknown as ReturnType<typeof testDb>, file: "", ids: 0 };
function openFile() {
  app.db = testDb(app.file);
  migrate(app.db);
  app.store = createStore(app.db, { id: () => `p${++app.ids}` });
}
export function fresh() {
  app.ids = 0;
  app.file = path.join(mkdtempSync(path.join(tmpdir(), "aics-")), "projects.db");
  openFile();
}
export async function start(url = "/") {
  await renderRouter("./app", { initialUrl: url });
}
export async function restart(url = "/") {
  await screen.unmount();
  app.db.close();
  openFile();
  await start(url);
}
export const press = async (testID: string) => void (await fireEvent.press(screen.getByTestId(testID)));
export const type = async (testID: string, text: string) => void (await fireEvent.changeText(screen.getByTestId(testID), text));
