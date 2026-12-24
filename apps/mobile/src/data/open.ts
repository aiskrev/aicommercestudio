import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import * as SQLite from "expo-sqlite";

import { type Db, type SqlValue, migrate } from "@/data/db";
import { type Store, createStore } from "@/data/projects";

const FILE = "projects.db";
const KEY = "projects_db_key";

/**
 * The database file is encrypted with SQLCipher. The random 256-bit key lives only in the system key
 * store (Android Keystore / iOS Keychain, this device only), never in the file, a log or a backup.
 */
function databaseKey(): string {
  const stored = SecureStore.getItem(KEY);
  if (stored) return stored;
  const key = Array.from(Crypto.getRandomBytes(32), (byte) => byte.toString(16).padStart(2, "0")).join("");
  SecureStore.setItem(KEY, key, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY });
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

export function openStore(): Store {
  const sqlite = SQLite.openDatabaseSync(FILE);
  try {
    sqlite.execSync(`PRAGMA key = "x'${databaseKey()}'"`);
    // Fails here, not later, when the key does not match the file.
    sqlite.getFirstSync("SELECT count(*) FROM sqlite_master");
    sqlite.execSync("PRAGMA journal_mode = WAL");
    sqlite.execSync("PRAGMA secure_delete = ON");
    const db = adapter(sqlite);
    migrate(db);
    return createStore(db, { id: () => Crypto.randomUUID() });
  } catch (error) {
    sqlite.closeSync();
    throw error;
  }
}

/** Last resort when the file cannot be opened (for example a lost key). Only on the user's explicit confirmation. */
export function deleteLocalDatabase(): void {
  SQLite.deleteDatabaseSync(FILE);
  void SecureStore.deleteItemAsync(KEY);
}
