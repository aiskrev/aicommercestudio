import type { ServiceKey } from "@/core/generated/types";
import type { Db } from "@/data/db";

export const PROJECT_KINDS = ["website", "store", "automation", "support"] as const;
export type ProjectKind = (typeof PROJECT_KINDS)[number];
export const isProjectKind = (value: unknown): value is ProjectKind => (PROJECT_KINDS as readonly unknown[]).includes(value);

/** Keys of the saved records; "enquiry" holds the results chosen for a request. */
export const TOOL_KEYS = ["roi", "finder", "team", "readiness", "solution", "enquiry", "quote"] as const;
export type ToolKey = (typeof TOOL_KEYS)[number];

export interface Project {
  id: string;
  kind: ProjectKind;
  name: string;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
  brief: unknown;
  /** Internal notes: left out of every export and request unless the user adds them. */
  notes: string;
  services: ServiceKey[];
  copiedFrom: string | null;
}

export interface ToolRecord {
  tool: ToolKey;
  /** What the user has typed so far, valid or not. */
  draft: unknown;
  /** Canonical inputs of the saved result. */
  inputs: unknown;
  result: unknown;
  modelVersion: string | null;
  savedAt: number | null;
}

export const NAME_MAX = 80;
export function cleanName(name: string): string {
  const printable = Array.from(name, (ch) => (ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 ? " " : ch)).join("");
  return Array.from(printable.replace(/\s+/g, " ").trim()).slice(0, NAME_MAX).join("");
}

interface ProjectRow {
  id: string;
  kind: ProjectKind;
  name: string;
  archived: number;
  created_at: number;
  updated_at: number;
  brief: string;
  notes: string;
  services: string;
  copied_from: string | null;
}
interface RecordRow {
  tool: ToolKey;
  draft: string;
  inputs: string | null;
  result: string | null;
  model_version: string | null;
  saved_at: number | null;
}

/** A damaged value must not make every project unreadable. */
function parse<T>(text: string | null, fallback: T): T {
  if (text === null) return fallback;
  try {
    return JSON.parse(text) as T;
  } catch {
    return fallback;
  }
}

const toProject = (row: ProjectRow): Project => ({
  id: row.id,
  kind: row.kind,
  name: row.name,
  archived: row.archived === 1,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
  brief: parse(row.brief, {}),
  notes: row.notes,
  services: parse<ServiceKey[]>(row.services, []),
  copiedFrom: row.copied_from,
});

export interface ProjectFilter {
  query?: string;
  kind?: ProjectKind;
  archived?: boolean;
}

export type Store = ReturnType<typeof createStore>;

/** Every read and write of local data. `notify` tells the screens that something changed. */
export function createStore(db: Db, deps: { id: () => string; now?: () => number }) {
  const now = deps.now ?? Date.now;
  const listeners = new Set<() => void>();
  let version = 0;
  const changed = () => {
    version += 1;
    for (const listener of [...listeners]) listener();
  };
  const touch = (id: string) => db.run("UPDATE projects SET updated_at = ? WHERE id = ?", now(), id);

  const get = (id: string): Project | null => {
    const row = db.all<ProjectRow>("SELECT * FROM projects WHERE id = ?", id)[0];
    return row ? toProject(row) : null;
  };
  const records = (id: string): Partial<Record<ToolKey, ToolRecord>> =>
    Object.fromEntries(
      db.all<RecordRow>("SELECT tool, draft, inputs, result, model_version, saved_at FROM records WHERE project_id = ?", id).map((row) => [
        row.tool,
        { tool: row.tool, draft: parse(row.draft, {}), inputs: parse(row.inputs, null), result: parse(row.result, null), modelVersion: row.model_version, savedAt: row.saved_at },
      ]),
    );

  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    version: () => version,

    list(filter: ProjectFilter = {}): Project[] {
      const rows = db.all<ProjectRow>("SELECT * FROM projects WHERE archived = ? ORDER BY updated_at DESC, id", filter.archived ? 1 : 0).map(toProject);
      // SQLite's LIKE and lower() only fold ASCII, so Cyrillic search is done here.
      const query = filter.query?.trim().toLocaleLowerCase();
      return rows.filter((p) => (!filter.kind || p.kind === filter.kind) && (!query || p.name.toLocaleLowerCase().includes(query)));
    },
    get,
    records,

    create(kind: ProjectKind, name: string): string {
      const id = deps.id();
      const time = now();
      db.run("INSERT INTO projects (id, kind, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)", id, kind, cleanName(name), time, time);
      changed();
      return id;
    },
    rename(id: string, name: string) {
      db.run("UPDATE projects SET name = ?, updated_at = ? WHERE id = ?", cleanName(name), now(), id);
      changed();
    },
    setArchived(id: string, archived: boolean) {
      db.run("UPDATE projects SET archived = ?, updated_at = ? WHERE id = ?", archived ? 1 : 0, now(), id);
      changed();
    },
    remove(id: string) {
      db.run("DELETE FROM projects WHERE id = ?", id);
      changed();
    },
    /** A full copy: rows are copied as text, so nothing is shared with the original. A sent request is not copied. */
    duplicate(id: string, name: string): string {
      const copy = deps.id();
      const time = now();
      db.transaction(() => {
        db.run(
          `INSERT INTO projects (id, kind, name, archived, created_at, updated_at, brief, notes, services, copied_from)
           SELECT ?, kind, ?, 0, ?, ?, brief, notes, services, id FROM projects WHERE id = ?`,
          copy,
          cleanName(name),
          time,
          time,
          id,
        );
        db.run(
          `INSERT INTO records (project_id, tool, draft, inputs, result, model_version, saved_at)
           SELECT ?, tool, draft, inputs, result, model_version, saved_at FROM records WHERE project_id = ? AND tool <> 'quote'`,
          copy,
          id,
        );
      });
      changed();
      return copy;
    },
    saveBrief(id: string, brief: unknown) {
      db.run("UPDATE projects SET brief = ?, updated_at = ? WHERE id = ?", JSON.stringify(brief), now(), id);
      changed();
    },
    saveNotes(id: string, notes: string) {
      db.run("UPDATE projects SET notes = ?, updated_at = ? WHERE id = ?", notes, now(), id);
      changed();
    },
    setServices(id: string, services: ServiceKey[]) {
      db.run("UPDATE projects SET services = ?, updated_at = ? WHERE id = ?", JSON.stringify([...new Set(services)]), now(), id);
      changed();
    },
    /** Keeps the typed values; the last saved result stays as it was. */
    saveDraft(id: string, tool: ToolKey, draft: unknown) {
      // A screen may still flush its draft while its project is being deleted.
      if (!get(id)) return;
      db.transaction(() => {
        db.run(
          "INSERT INTO records (project_id, tool, draft) VALUES (?, ?, ?) ON CONFLICT (project_id, tool) DO UPDATE SET draft = excluded.draft",
          id,
          tool,
          JSON.stringify(draft),
        );
        touch(id);
      });
      changed();
    },
    saveResult(id: string, tool: ToolKey, data: { draft: unknown; inputs: unknown; result: unknown; modelVersion: string }) {
      if (!get(id)) return;
      const time = now();
      db.transaction(() => {
        db.run(
          `INSERT INTO records (project_id, tool, draft, inputs, result, model_version, saved_at) VALUES (?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (project_id, tool) DO UPDATE SET draft = excluded.draft, inputs = excluded.inputs, result = excluded.result,
             model_version = excluded.model_version, saved_at = excluded.saved_at`,
          id,
          tool,
          JSON.stringify(data.draft),
          JSON.stringify(data.inputs),
          JSON.stringify(data.result),
          data.modelVersion,
          time,
        );
        touch(id);
      });
      changed();
    },
    /** All projects and results; settings (language, theme) are kept. */
    clearProjects() {
      db.transaction(() => {
        db.exec("DELETE FROM records");
        db.exec("DELETE FROM projects");
      });
      // Without VACUUM the deleted text would stay in free pages of the file.
      db.exec("VACUUM");
      changed();
    },
    setting(key: string): string | null {
      return db.all<{ value: string }>("SELECT value FROM settings WHERE key = ?", key)[0]?.value ?? null;
    },
    setSetting(key: string, value: string) {
      db.run("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", key, value);
      changed();
    },
  };
}
