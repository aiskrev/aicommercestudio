// Lengths and formats of the store materials (limits checked in the consoles' help pages on 2026-12-23).
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { readFileSync } from "node:fs";
import test from "node:test";

const dir = new URL("../../../release/mobile/", import.meta.url);
const parse = (file) => Object.fromEntries(readFileSync(new URL(file, dir), "utf8").replace(/\r\n/g, "\n").split(/^## /m).slice(1).map((part) => { const at = part.indexOf("\n"); return [part.slice(0, at).trim(), part.slice(at + 1).trim()]; }));
const length = (text) => [...text].length;

test("App Store text limits", () => {
  const x = parse("apple/listing.en-GB.md");
  assert.ok(length(x.name) >= 2 && length(x.name) <= 30);
  assert.ok(length(x.subtitle) <= 30, `subtitle ${length(x.subtitle)}`);
  assert.ok(length(x.promotional) <= 170);
  assert.ok(Buffer.byteLength(x.keywords) <= 100, `keywords ${Buffer.byteLength(x.keywords)}`);
  assert.ok(x.keywords.split(",").every((k) => k.length > 2 && k === k.trim()));
  assert.ok(length(x.description) <= 4000);
  assert.ok(length(x.release_notes) <= 4000);
});
test("Google Play text limits", () => {
  for (const file of ["google/listing.bg-BG.md", "google/listing.en-GB.md"]) {
    const x = parse(file);
    assert.ok(length(x.name) <= 30);
    assert.ok(length(x.short_description) <= 80, `${file} short ${length(x.short_description)}`);
    assert.ok(length(x.full_description) > 200 && length(x.full_description) <= 4000);
    assert.ok(length(x.release_notes) <= 500);
  }
});
test("image sizes and transparency", () => {
  const png = (file) => { const b = readFileSync(new URL(file, dir)); return { width: b.readUInt32BE(16), height: b.readUInt32BE(20), alpha: b[25] === 6, bytes: b.length }; };
  const icon = png("google/graphics/icon-512.png");
  assert.deepEqual([icon.width, icon.height, icon.alpha], [512, 512, true]);
  assert.ok(icon.bytes <= 1024 * 1024);
  const feature = png("google/graphics/feature-1024x500.png");
  assert.deepEqual([feature.width, feature.height, feature.alpha], [1024, 500, false]);
  const ios = png("../../apps/mobile/assets/icon.png");
  assert.deepEqual([ios.width, ios.height, ios.alpha], [1024, 1024, false]);
});
