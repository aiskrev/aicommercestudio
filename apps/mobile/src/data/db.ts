/** The subset of SQLite the app needs. The device uses expo-sqlite, the tests use node:sqlite with the same SQL. */
export type SqlValue = string | number | null;
export interface Db {
  exec(sql: string): void;
  run(sql: string, ...params: SqlValue[]): void;
  all<T>(sql: string, ...params: SqlValue[]): T[];
  /** Runs `work` in one transaction; everything is rolled back when it throws. */
  transaction(work: () => void): void;
}

/** One entry per schema version. Never edit a released entry: add the next one. */
export const MIGRATIONS: readonly string[] = [
  `CREATE TABLE projects (
     id TEXT PRIMARY KEY NOT NULL,
     kind TEXT NOT NULL,
     name TEXT NOT NULL,
     archived INTEGER NOT NULL DEFAULT 0,
     created_at INTEGER NOT NULL,
     updated_at INTEGER NOT NULL,
     brief TEXT NOT NULL DEFAULT '{}'
   );
   CREATE TABLE records (
     project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
     tool TEXT NOT NULL,
     draft TEXT NOT NULL,
     inputs TEXT,
     result TEXT,
     model_version TEXT,
     saved_at INTEGER,
     PRIMARY KEY (project_id, tool)
   );
   CREATE TABLE settings (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);`,
  `ALTER TABLE projects ADD COLUMN notes TEXT NOT NULL DEFAULT '';
   ALTER TABLE projects ADD COLUMN services TEXT NOT NULL DEFAULT '[]';
   ALTER TABLE projects ADD COLUMN copied_from TEXT;
   CREATE INDEX projects_updated ON projects (archived, updated_at DESC);`,
];

export const SCHEMA_VERSION = MIGRATIONS.length;

export class NewerSchemaError extends Error {
  constructor(found: number) {
    super(`Local data uses schema ${found}, this app supports ${SCHEMA_VERSION}`);
    this.name = "NewerSchemaError";
  }
}

/** Brings the database to the latest schema, one transaction per version. */
export function migrate(db: Db, target = SCHEMA_VERSION): void {
  db.exec("PRAGMA foreign_keys = ON");
  const current = db.all<{ user_version: number }>("PRAGMA user_version")[0]?.user_version ?? 0;
  // Data written by a newer app is left alone instead of being damaged.
  if (current > SCHEMA_VERSION) throw new NewerSchemaError(current);
  for (let version = current; version < target; version++) {
    db.transaction(() => {
      db.exec(MIGRATIONS[version]);
      db.exec(`PRAGMA user_version = ${version + 1}`);
    });
  }
}
