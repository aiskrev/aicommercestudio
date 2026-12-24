import { DatabaseSync } from "node:sqlite";

import type { Db, SqlValue } from "@/data/db";

/** Real SQLite for the tests, behind the same interface as expo-sqlite on the device. */
export function testDb(file = ":memory:"): Db & { close(): void } {
  const db = new DatabaseSync(file);
  return {
    exec: (sql) => db.exec(sql),
    run: (sql, ...params: SqlValue[]) => void db.prepare(sql).run(...params),
    all: <T,>(sql: string, ...params: SqlValue[]) => db.prepare(sql).all(...params) as T[],
    transaction(work) {
      db.exec("BEGIN");
      try {
        work();
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    close: () => db.close(),
  };
}
