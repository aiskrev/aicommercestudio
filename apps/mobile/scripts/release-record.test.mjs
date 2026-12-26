import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

/** The file the website offers (apps/web/src/lib/mobile-release.json) against the record of what was signed. */
const read = (path) => readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8");
const record = JSON.parse(read("apps/web/src/lib/mobile-release.json"));
const part = (text) => text.split(".").map(Number);

test("the version is in the tag and in the file name", () => {
  assert.equal(new URL(record.url).pathname, `/aiskrev/aicommercestudio/releases/download/app-v${record.version}/aics-${record.version}.apk`);
});

test("size, checksum, certificate and address are those of the file signed for this version", () => {
  const section = read("docs/mobile/ARTIFACTS.md").split(/^## /m).find((text) => text.startsWith(`Версия ${record.version}`)) ?? "";
  const signed = section.slice(section.indexOf("Подписан от собственика"));
  const row = (name) => signed.split("\n").find((line) => line.startsWith(`| ${name} |`)) ?? "";
  assert.equal(Number(row("Размер").replace(/\D/g, "")), record.bytes);
  assert.ok(row("SHA-256").includes(record.sha256));
  assert.ok(row("SHA-256 на сертификата").includes(record.certificateSha256));
  assert.ok(row("Публично копие").includes(record.url));
});

test("every signed version has the same certificate, or an update would not install over the old one", () => {
  const rows = read("docs/mobile/ARTIFACTS.md").match(/^\| SHA-256 на сертификата \|.*$/gm) ?? [];
  assert.ok(rows.length >= 2);
  for (const row of rows) assert.ok(row.includes(record.certificateSha256));
});

test("the website does not offer a version newer than the code", () => {
  const [published, code] = [part(record.version), part(JSON.parse(read("apps/mobile/package.json")).version)];
  const first = published.findIndex((n, i) => n !== code[i]);
  assert.ok(first === -1 || published[first] < code[first]);
});
