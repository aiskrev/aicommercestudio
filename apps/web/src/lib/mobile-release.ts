import release from "@/lib/mobile-release.json";

/** The Android file offered on the app page. Filled in only after the owner has signed and published it. */
export interface MobileRelease {
  version: string;
  /** Public address of the signed APK (an asset of a GitHub release of this repository). */
  url: string;
  bytes: number;
  sha256: string;
  /** SHA-256 of the signing certificate: every later version has the same one. */
  certificateSha256: string;
  /** Publication date, YYYY-MM-DD. */
  date: string;
}

const RELEASES = "https://github.com/aiskrev/aicommercestudio/releases/download/";

/** Rejects a record that could lead visitors to a wrong or unverifiable file. */
export function parseMobileRelease(value: unknown): MobileRelease | null {
  if (value === null) return null;
  const item = value as MobileRelease;
  const valid =
    /^\d+\.\d+\.\d+$/.test(item.version) &&
    item.url.startsWith(RELEASES) &&
    item.url.endsWith(".apk") &&
    !/unsigned|preview|test/i.test(item.url) &&
    Number.isInteger(item.bytes) &&
    item.bytes > 0 &&
    /^[0-9a-f]{64}$/.test(item.sha256) &&
    /^[0-9a-f]{64}$/.test(item.certificateSha256) &&
    /^\d{4}-\d{2}-\d{2}$/.test(item.date);
  if (!valid) throw new Error("lib/mobile-release.json is not a valid release record");
  return item;
}

/** `null` until there is a published file: the page answers 404 and nothing links to it. */
export const mobileRelease = parseMobileRelease(release);

/** Always leads to the current Android file (app/android.apk/route.ts). */
export const androidFilePath = "/android.apk";
