/* global jest */
jest.mock("expo-print", () => ({ printToFileAsync: jest.fn(async () => ({ uri: "file:///cache/Print/x.pdf" })) }));
jest.mock("expo-sharing", () => ({ isAvailableAsync: jest.fn(async () => true), shareAsync: jest.fn(async () => undefined) }));
jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock("expo-crypto", () => ({ randomUUID: () => jest.requireActual("node:crypto").randomUUID() }));
jest.mock("expo-system-ui", () => ({ setBackgroundColorAsync: jest.fn(async () => undefined) }));
jest.mock("expo-splash-screen", () => ({ preventAutoHideAsync: jest.fn(async () => true), hide: jest.fn() }));
jest.mock("expo-localization", () => ({ getLocales: () => [{ languageCode: "bg" }] }));
jest.mock("expo-file-system", () => {
  class Entry { constructor(...parts) { this.uri = parts.map((p) => p.uri ?? p).join("/"); this.exists = false; } create() {} delete() {} async move(to) { this.uri = to.uri; } }
  return { Directory: Entry, File: Entry, Paths: { cache: "file:///cache" } };
});
jest.mock("expo-constants", () => {
  const actual = jest.requireActual("expo-constants");
  const { name, siteUrl, apiUrl, nativeRequests, onlineCosts, siteDownload, projectBrief, contactDomain } = require("./config/variants.json").development;
  const expoConfig = { ...actual.default.expoConfig, name, version: "0.1.0", extra: { variant: "development", build: 1, siteUrl, apiUrl, nativeRequests, onlineCosts, siteDownload, projectBrief, contactDomain } };
  return { ...actual, __esModule: true, default: new Proxy(actual.default, { get: (target, key) => (key === "expoConfig" ? expoConfig : target[key]) }) };
});
