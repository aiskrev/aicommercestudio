import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import * as SQLite from "expo-sqlite";

import { type Db, NewerSchemaError, type SqlValue, migrate } from "@/data/db";
import { type Store, createStore } from "@/data/projects";

const FILE = "projects.db";
const KEY = "projects_db_key";

/**
 * Why the local file did not open. The code is shown on the screen, so a user can read it out. It never holds
 * the original error: a database message may quote stored text.
 */
export type OpenCode = "KEY-READ" | "KEY-MISSING" | "KEY-SAVE" | "DB-OPEN" | "DB-KEY" | "DB-SETUP" | "DB-NEWER";
export class OpenError extends Error {
  constructor(readonly code: OpenCode) {
    super(code);
    this.name = "OpenError";
  }
}
function step<T>(code: OpenCode, work: () => T): T {
  try {
    return work();
  } catch (error) {
    if (error instanceof OpenError) throw error;
    throw new OpenError(error instanceof NewerSchemaError ? "DB-NEWER" : code);
  }
}

/** True for a new or empty file. An encrypted one cannot be read without its key. */
function fileIsEmpty(): boolean {
  const probe = step("DB-OPEN", () => SQLite.openDatabaseSync(FILE, { useNewConnection: true }));
  try {
    return probe.getFirstSync<{ n: number }>("SELECT count(*) AS n FROM sqlite_master")?.n === 0;
  } catch {
    return false;
  } finally {
    probe.closeSync();
  }
}

/**
 * The database file is encrypted with SQLCipher. The random 256-bit key lives only in the system key
 * store (Android Keystore / iOS Keychain, this device only), never in the file, a log or a backup.
 */
function databaseKey(): string {
  const stored = step("KEY-READ", () => SecureStore.getItem(KEY));
  if (stored) return stored;
  // A new key cannot open old data (a phone restored from a backup gets the file without the key), so none is saved over it.
  if (!fileIsEmpty()) throw new OpenError("KEY-MISSING");
  const key = Array.from(Crypto.getRandomBytes(32), (byte) => byte.toString(16).padStart(2, "0")).join("");
  step("KEY-SAVE", () => SecureStore.setItem(KEY, key, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY }));
  return key;
}

function adapter(db: SQLite.SQLiteDatabase): Db {
  return {
    exec: (sql) => db.execSync(sql),
    run: (sql, ...params: SqlValue[]) => void db.runSync(sql, params),
    all: <T>(sql: string, ...params: SqlValue[]) => db.getAllSync<T>(sql, params),
    transaction: (work) => db.withTransactionSync(work),
  };
}

/** @throws {OpenError} */
export function openStore(): Store {
  const key = databaseKey();
  const sqlite = step("DB-OPEN", () => SQLite.openDatabaseSync(FILE));
  try {
    step("DB-KEY", () => {
      sqlite.execSync(`PRAGMA key = "x'${key}'"`);
      // Fails here, not later, when the key does not match the file.
      sqlite.getFirstSync("SELECT count(*) FROM sqlite_master");
    });
    return step("DB-SETUP", () => {
      sqlite.execSync("PRAGMA journal_mode = WAL");
      sqlite.execSync("PRAGMA secure_delete = ON");
      const db = adapter(sqlite);
      migrate(db);
      return createStore(db, { id: () => Crypto.randomUUID() });
    });
  } catch (error) {
    sqlite.closeSync();
    throw error;
  }
}

/**
 * Last resort when the file cannot be opened (for example a lost key). Only on the user's explicit confirmation.
 * Wait for it before opening again: a key deleted later would be the key of the new file.
 */
export async function deleteLocalDatabase(): Promise<void> {
  try {
    SQLite.deleteDatabaseSync(FILE);
  } catch {
    // There may be no file yet. If one is left, opening it fails again and the screen stays.
  }
  try {
    await SecureStore.deleteItemAsync(KEY);
  } catch {
    // The old key is still valid for a new, empty file.
  }
}
