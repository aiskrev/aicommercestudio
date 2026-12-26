// Refuses a production build that is not ready for the public. Runs before every production build.
//   node scripts/check-release.mjs [variant=production] [--bundle dist/android]
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LOCAL_HOST = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.0\.0\.0|\[)|\.(test|local|localhost|example|invalid)$|(^|\.)example\.|(^|[.-])(staging|dev|test|preview|mock)([.-]|$)/i;

/** @returns {string[]} reasons why this configuration must not be published */
export function problems(config, { appConfig = "", env = {} } = {}) {
  const found = [];
  for (const key of ["siteUrl", "apiUrl"]) {
    let url;
    try { url = new URL(config[key]); } catch { found.push(`${key} is not an address`); continue; }
    if (url.protocol !== "https:") found.push(`${key} is not https`);
    if (LOCAL_HOST.test(url.hostname)) found.push(`${key} points to a local or test host: ${url.hostname}`);
  }
  if (/\.(dev|preview|test|debug)$|example/i.test(config.id)) found.push(`temporary identifier: ${config.id}`);
  if (/\b(dev|preview|test|debug)\b/i.test(config.name)) found.push(`temporary name: ${config.name}`);
  if (/dev|preview|test/i.test(config.scheme)) found.push(`temporary link scheme: ${config.scheme}`);
  if (LOCAL_HOST.test(config.contactDomain ?? "")) found.push("contactDomain is a test domain");
  const confirmed = config.ownerConfirmed ?? {};
  if (!confirmed.identifiers) found.push("the owner has not confirmed the name and the identifier");
  if (!confirmed.contact) found.push("the owner has not confirmed the public contact domain");
  if (!confirmed.privacy) found.push("the owner has not confirmed the mobile privacy text");
  if (config.nativeRequests && !confirmed.nativeRequests) found.push("the owner has not approved sending requests from the app");
  if (config.projectBrief && !confirmed.projectBrief) found.push("the owner has not approved the project summary in requests");
  for (const key of Object.keys(config)) if (/mock|fake|debug|devMenu|secret|token|password/i.test(key) && config[key]) found.push(`"${key}" is not allowed in a public build`);
  for (const key of Object.keys(env)) if (/^EXPO_PUBLIC_/.test(key)) found.push(`${key} would be readable in the app; public values belong in config/variants.json`);
  if (env.MOBILE_API_URL) found.push("MOBILE_API_URL is set; it is for development only");
  if (appConfig && !/updates:\s*\{\s*enabled:\s*false\s*\}/.test(appConfig)) found.push("over-the-air updates must stay disabled");
  if (appConfig && !/allowBackup:\s*false/.test(appConfig)) found.push("Android backup must stay disabled");
  return found;
}

/** Addresses that must not be in the compiled JavaScript. Hermes keeps strings readable. */
export function bundleProblems(text) {
  return ["10.0.2.2", "127.0.0.1:8400", "host.docker.internal", "mobile-test@example.com"].filter((s) => text.includes(s)).map((s) => `the bundle contains ${s}`);
}

function files(dir) {
  return readdirSync(dir).flatMap((name) => { const file = path.join(dir, name); return statSync(file).isDirectory() ? files(file) : [file]; });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const at = args.indexOf("--bundle");
  const dir = at >= 0 ? path.resolve(root, args[at + 1]) : null;
  const name = args.find((a, i) => !a.startsWith("--") && i !== at + 1) ?? "production";
  const config = JSON.parse(readFileSync(path.join(root, "config/variants.json"), "utf8"))[name];
  if (!config) { console.error(`Unknown variant: ${name}`); process.exit(2); }
  const found = problems(config, { appConfig: readFileSync(path.join(root, "app.config.ts"), "utf8"), env: process.env });
  if (dir) {
    if (!existsSync(dir)) found.push(`no bundle in ${dir}`);
    else for (const file of files(dir)) if (/\.(hbc|js|json)$/.test(file)) found.push(...bundleProblems(readFileSync(file, "latin1")));
  }
  if (found.length) { console.error(`${name}: NOT ready for the public\n- ${found.join("\n- ")}`); process.exit(1); }
  console.log(`${name}: ready`);
}
