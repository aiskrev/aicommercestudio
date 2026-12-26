import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { bundleProblems, problems } from "./check-release.mjs";

const variants = JSON.parse(readFileSync(new URL("../config/variants.json", import.meta.url), "utf8"));
const yes = { contact: true, nativeRequests: true, identifiers: true, privacy: true };
const ready = { ...variants.production, ownerConfirmed: yes };

test("a fully confirmed production configuration passes", () => assert.deepEqual(problems(ready), []));
test("each unconfirmed decision blocks", () => {
  for (const key of Object.keys(yes)) assert.equal(problems({ ...ready, ownerConfirmed: { ...yes, [key]: false } }).length, 1, key);
  assert.deepEqual(problems({ ...ready, nativeRequests: false, ownerConfirmed: { ...yes, nativeRequests: false } }), []);
});
test("the project summary needs its own approval", () => {
  assert.equal(problems({ ...ready, projectBrief: true }).length, 1);
  assert.deepEqual(problems({ ...ready, projectBrief: true, ownerConfirmed: { ...yes, projectBrief: true } }), []);
});
test("development and preview never pass, even when confirmed", () => {
  for (const name of ["development", "preview"]) assert.ok(problems({ ...variants[name], ownerConfirmed: yes }).length > 0, name);
});
test("local, test and unencrypted addresses are refused", () => {
  for (const apiUrl of ["http://ai-commercestudio.com", "https://localhost:8400", "https://10.0.2.2", "https://192.168.1.5", "https://172.16.0.1", "https://api.test", "https://staging.ai-commercestudio.com", "https://api.example.com", "not a url"]) assert.ok(problems({ ...ready, apiUrl }).length > 0, apiUrl);
});
test("fake answers, public variables and enabled updates are refused", () => {
  assert.ok(problems({ ...ready, mockApi: true }).length);
  assert.ok(problems({ ...ready, debugMenu: true }).length);
  assert.ok(problems(ready, { env: { EXPO_PUBLIC_KEY: "x" } }).length);
  assert.ok(problems(ready, { env: { MOBILE_API_URL: "http://x" } }).length);
  assert.ok(problems(ready, { appConfig: "updates: { enabled: true }, allowBackup: false" }).length);
});
test("test addresses in the bundle are found", () => {
  assert.equal(bundleProblems("abc http://10.0.2.2:8400").length, 1);
  assert.deepEqual(bundleProblems("https://ai-commercestudio.com"), []);
});
