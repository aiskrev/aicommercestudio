import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { fireEvent, renderRouter, screen, waitFor } from "expo-router/testing-library";
import * as SplashScreen from "expo-splash-screen";
import { Alert } from "react-native";

import { MIGRATIONS, SCHEMA_VERSION, migrate } from "@/data/db";
import { OpenError, deleteLocalDatabase, openStore } from "@/data/open";
import { testDb } from "@/test-db";

/**
 * The phone: one file, one key store. The SQL is real (node:sqlite); encryption is modelled by its one rule,
 * that a file written with a key can be read only with that key.
 */
const phone = { file: "", key: null as string | null, stored: null as string | null, readFails: false, saveFails: false, saved: [] as string[], deleteDelay: 0, handles: 0 };
const mockPhone = phone;
const mockTestDb = testDb;

jest.mock("expo-crypto", () => ({ getRandomBytes: (n: number) => Uint8Array.from({ length: n }, () => Math.floor(Math.random() * 256)), randomUUID: () => "id-1" }));
jest.mock("expo-secure-store", () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1,
  getItem: () => { if (mockPhone.readFails) throw new Error("User interaction is not allowed"); return mockPhone.stored; },
  setItem: (_: string, value: string) => { if (mockPhone.saveFails) throw new Error("no space"); mockPhone.stored = value; mockPhone.saved.push(value); },
  deleteItemAsync: () => new Promise<void>((done) => setTimeout(() => { mockPhone.stored = null; done(); }, mockPhone.deleteDelay)),
}));
jest.mock("expo-sqlite", () => ({
  openDatabaseSync: () => {
    const db = mockTestDb(mockPhone.file);
    let key: string | null = null;
    let open = true;
    mockPhone.handles++;
    const readable = () => { if (mockPhone.key !== null && mockPhone.key !== key) throw new Error("file is not a database: ТАЙНА"); };
    return {
      execSync: (sql: string) => {
        const match = /^PRAGMA key = "x'(\w+)'"$/.exec(sql);
        if (match) { key = match[1]; return; }
        readable();
        db.exec(sql);
        if (key) mockPhone.key = key;
      },
      runSync: (sql: string, params: never[]) => { readable(); db.run(sql, ...params); },
      getAllSync: (sql: string, params: never[]) => { readable(); return db.all(sql, ...params); },
      getFirstSync: (sql: string) => { readable(); return db.all(sql)[0]; },
      withTransactionSync: (work: () => void) => db.transaction(work),
      closeSync: () => { if (open) { open = false; mockPhone.handles--; db.close(); } },
    };
  },
  deleteDatabaseSync: () => {
    if (mockPhone.key === null) throw new Error("Database not found");
    for (const end of ["", "-wal", "-shm"]) jest.requireActual<typeof import("node:fs")>("node:fs").rmSync(mockPhone.file + end, { force: true });
    mockPhone.key = null;
  },
}));

let folder = "";
beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), "aics-open-"));
  Object.assign(phone, { file: path.join(folder, "projects.db"), key: null, stored: null, readFails: false, saveFails: false, saved: [], deleteDelay: 0, handles: 0 });
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

function code(): string {
  try {
    openStore();
    return "opened";
  } catch (error) {
    expect(error).toBeInstanceOf(OpenError);
    expect(String((error as Error).message)).not.toContain("ТАЙНА");
    return (error as OpenError).code;
  }
}

test("first start saves one key; the next start opens the same data with it", () => {
  openStore().create("website", "Сайт");
  expect(phone.saved).toHaveLength(1);
  expect(phone.saved[0]).toMatch(/^[0-9a-f]{64}$/);
  expect(openStore().list().map((p) => p.name)).toEqual(["Сайт"]);
  expect(phone.saved).toHaveLength(1);
});

test("data without its key is left alone: no new key, no change, and it opens again when the key is back", () => {
  openStore().create("website", "Сайт");
  const key = phone.stored;
  phone.stored = null;
  expect(code()).toBe("KEY-MISSING");
  expect(code()).toBe("KEY-MISSING");
  expect(phone.saved).toHaveLength(1);
  expect(phone.stored).toBeNull();
  phone.stored = key;
  expect(openStore().list()).toHaveLength(1);
});

test("a key store that is locked or full gets its own code and changes nothing", () => {
  openStore();
  phone.readFails = true;
  expect(code()).toBe("KEY-READ");
  phone.readFails = false;
  expect(code()).toBe("opened");
  Object.assign(phone, { file: path.join(folder, "other.db"), key: null, stored: null, saveFails: true });
  expect(code()).toBe("KEY-SAVE");
});

test("a wrong key and a newer file have different codes, and the failed connections are closed", () => {
  openStore();
  const before = phone.handles;
  const key = phone.stored;
  phone.stored = "0".repeat(64);
  expect(code()).toBe("DB-KEY");
  phone.stored = key;
  const db = testDb(phone.file);
  db.exec(`PRAGMA user_version = ${SCHEMA_VERSION + 1}`);
  db.close();
  expect(code()).toBe("DB-NEWER");
  expect(phone.handles).toBe(before);
});

test("a file of the first schema is upgraded and keeps its projects", () => {
  const db = testDb(phone.file);
  migrate(db, 1);
  expect(MIGRATIONS.length).toBeGreaterThan(1);
  db.run("INSERT INTO projects (id, kind, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)", "old", "store", "Стар проект", 1, 1);
  db.close();
  phone.stored = phone.key = "a".repeat(64);
  expect(openStore().list().map((p) => [p.id, p.name])).toEqual([["old", "Стар проект"]]);
});

test("deleting waits for the key, so the new file still opens after a restart", async () => {
  openStore().create("website", "Сайт");
  phone.stored = null;
  phone.deleteDelay = 30;
  await deleteLocalDatabase();
  openStore().create("store", "Нов");
  await new Promise((done) => setTimeout(done, 60));
  expect(openStore().list().map((p) => p.name)).toEqual(["Нов"]);
});

test("deleting works when there is no file yet", async () => {
  await expect(deleteLocalDatabase()).resolves.toBeUndefined();
});

test("the screen shows the code, hides the splash screen, and after a confirmed delete the app starts", async () => {
  openStore().create("website", "Сайт");
  phone.stored = null;
  await renderRouter("./app", { initialUrl: "/" });
  expect(screen.getByTestId("startup-code")).toHaveTextContent("Код на грешката: KEY-MISSING");
  expect(screen.getByText(/ключът му липсва/)).toBeTruthy();
  expect(SplashScreen.hide).toHaveBeenCalled();
  const alert = jest.spyOn(Alert, "alert").mockImplementation((_t, _m, buttons) => buttons?.[1].onPress?.());
  await fireEvent.press(screen.getByText("Изтрийте данните"));
  await waitFor(() => expect(screen.getByTestId("home-kind-website")).toBeTruthy());
  alert.mockRestore();
});
