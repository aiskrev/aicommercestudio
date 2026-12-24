import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { NewerSchemaError, SCHEMA_VERSION, migrate } from "@/data/db";
import { cleanName, createStore } from "@/data/projects";
import { testDb } from "@/test-db";

let ids = 0;
let clock = 1000;
const open = (db = testDb()) => {
  migrate(db);
  return createStore(db, { id: () => `p${++ids}`, now: () => ++clock });
};

describe("projects", () => {
  it("keeps a project and its result after the database is closed and opened again", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "aics-"));
    try {
      const file = path.join(dir, "a.db");
      const first = testDb(file);
      const store = open(first);
      const id = store.create("automation", "Обработка на поръчки");
      store.saveResult(id, "roi", { draft: { a: "1,5" }, inputs: { a: 1.5 }, result: { b: 2 }, modelVersion: "m1" });
      first.close();
      const second = testDb(file);
      const again = open(second);
      expect(again.get(id)?.name).toBe("Обработка на поръчки");
      expect(again.records(id).roi).toMatchObject({ draft: { a: "1,5" }, inputs: { a: 1.5 }, result: { b: 2 }, modelVersion: "m1" });
      second.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("duplicates without sharing anything and without the sent request", () => {
    const store = open();
    const id = store.create("automation", "A");
    store.saveBrief(id, { answers: { goal: ["time"] } });
    store.saveNotes(id, "note");
    store.setServices(id, ["automation"]);
    store.saveResult(id, "roi", { draft: { v: "1" }, inputs: { v: 1 }, result: { r: 1 }, modelVersion: "m" });
    store.saveDraft(id, "quote", { state: "sent", reference: "AB" });
    const copy = store.duplicate(id, "A 2");
    expect(store.records(copy).quote).toBeUndefined();
    expect(store.get(copy)).toMatchObject({ name: "A 2", kind: "automation", notes: "note", services: ["automation"], copiedFrom: id });
    store.saveDraft(copy, "roi", { v: "9" });
    store.saveBrief(copy, { answers: {} });
    store.saveNotes(copy, "changed");
    expect(store.records(id).roi?.draft).toEqual({ v: "1" });
    expect(store.get(id)?.brief).toEqual({ answers: { goal: ["time"] } });
    expect(store.get(id)?.notes).toBe("note");
  });

  it("keeps the saved result when only the draft changes", () => {
    const store = open();
    const id = store.create("automation", "A");
    store.saveResult(id, "roi", { draft: { v: "1" }, inputs: { v: 1 }, result: { r: 1 }, modelVersion: "m" });
    store.saveDraft(id, "roi", { v: "" });
    expect(store.records(id).roi).toMatchObject({ draft: { v: "" }, inputs: { v: 1 }, result: { r: 1 } });
  });

  it("archives, restores, searches in Cyrillic, filters and orders by last change", () => {
    const store = open();
    const a = store.create("website", "Нов САЙТ");
    const b = store.create("store", "Магазин");
    expect(store.list().map((p) => p.id)).toEqual([b, a]);
    store.rename(a, "  Нов   САЙТ ");
    expect(store.list().map((p) => p.id)).toEqual([a, b]);
    expect(store.list({ query: "сайт" }).map((p) => p.id)).toEqual([a]);
    expect(store.list({ query: "100%" })).toEqual([]);
    expect(store.list({ kind: "store" }).map((p) => p.id)).toEqual([b]);
    store.setArchived(a, true);
    expect(store.list().map((p) => p.id)).toEqual([b]);
    expect(store.list({ archived: true }).map((p) => p.id)).toEqual([a]);
    store.setArchived(a, false);
    expect(store.list()).toHaveLength(2);
  });

  it("deletes one project with its results, or everything except settings", () => {
    const db = testDb();
    const store = open(db);
    const a = store.create("website", "A");
    const b = store.create("website", "B");
    for (const id of [a, b]) store.saveDraft(id, "roi", { x: "1" });
    store.setSetting("locale", "en");
    store.remove(a);
    expect(store.get(a)).toBeNull();
    expect(db.all("SELECT * FROM records")).toHaveLength(1);
    store.clearProjects();
    expect(store.list()).toEqual([]);
    expect(db.all("SELECT * FROM records")).toEqual([]);
    expect(store.setting("locale")).toBe("en");
  });

  it("rolls a failed write back completely", () => {
    const db = testDb();
    const store = open(db);
    expect(() => db.transaction(() => { db.run("INSERT INTO settings (key, value) VALUES (?, ?)", "x", "1"); throw new Error("stop"); })).toThrow("stop");
    expect(store.setting("x")).toBeNull();
    // A project deleted while its screen still holds a draft: nothing is written and nothing breaks.
    store.saveDraft("missing", "roi", { x: 1 });
    expect(db.all("SELECT * FROM records")).toEqual([]);
  });

  it("survives a damaged value", () => {
    const db = testDb();
    const store = open(db);
    const id = store.create("website", "A");
    db.run("UPDATE projects SET brief = '{broken' WHERE id = ?", id);
    expect(store.get(id)).toMatchObject({ name: "A", brief: {} });
  });

  it("cleans names without cutting an emoji in half", () => {
    expect(cleanName(" a\u0000\n b ")).toBe("a b");
    expect(cleanName("😀".repeat(100))).toBe("😀".repeat(80));
  });

  it("tells subscribers about changes", () => {
    const store = open();
    const seen = jest.fn();
    const off = store.subscribe(seen);
    store.create("website", "A");
    off();
    store.create("website", "B");
    expect(seen).toHaveBeenCalledTimes(1);
  });
});

describe("migrations", () => {
  it("upgrades version 1 with its data", () => {
    const db = testDb();
    migrate(db, 1);
    expect(db.all("PRAGMA user_version")).toEqual([{ user_version: 1 }]);
    db.run("INSERT INTO projects (id, kind, name, created_at, updated_at, brief) VALUES ('old', 'automation', 'Стар', 1, 2, '{\"answers\":{\"goal\":[\"time\"]}}')");
    db.run("INSERT INTO records VALUES ('old', 'roi', '{\"v\":\"1\"}', '{\"v\":1}', '{\"r\":1}', '2026-10.1', 5)");
    const store = open(db);
    expect(db.all("PRAGMA user_version")).toEqual([{ user_version: SCHEMA_VERSION }]);
    expect(store.get("old")).toMatchObject({ name: "Стар", notes: "", services: [], copiedFrom: null, brief: { answers: { goal: ["time"] } } });
    expect(store.records("old").roi).toMatchObject({ modelVersion: "2026-10.1", result: { r: 1 } });
  });

  it("does nothing the second time and refuses data from a newer app", () => {
    const db = testDb();
    migrate(db);
    migrate(db);
    db.exec(`PRAGMA user_version = ${SCHEMA_VERSION + 1}`);
    expect(() => migrate(db)).toThrow(NewerSchemaError);
  });
});
