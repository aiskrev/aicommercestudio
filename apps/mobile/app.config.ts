import type { ExpoConfig } from "expo/config";

import variants from "./config/variants.json";
import { version } from "./package.json";

type VariantName = keyof typeof variants;
const name = (process.env.APP_VARIANT ?? "development") as VariantName;
const variant = variants[name];
if (!variant) throw new Error(`Unknown APP_VARIANT: ${name}`);

/** Raised for every binary that leaves the computer (docs/mobile/ENVIRONMENT.md). */
const BUILD_NUMBER = 2;
const development = name === "development";
// A physical phone reaches the local API over the computer's address. Development only.
const apiUrl = (development && process.env.MOBILE_API_URL) || variant.apiUrl;

const config: ExpoConfig = {
  name: variant.name,
  slug: "aics-mobile",
  version,
  scheme: variant.scheme,
  orientation: "default",
  userInterfaceStyle: "automatic",
  icon: "./assets/icon.png",
  // No over-the-air updates in the first release (section 03 of the brief).
  updates: { enabled: false },
  ios: {
    bundleIdentifier: variant.id,
    buildNumber: String(BUILD_NUMBER),
    supportsTablet: false,
    infoPlist: { CFBundleDevelopmentRegion: "bg", CFBundleLocalizations: ["bg", "en"] },
  },
  android: {
    package: variant.id,
    versionCode: BUILD_NUMBER,
    allowBackup: false,
    adaptiveIcon: { foregroundImage: "./assets/adaptive-foreground.png", backgroundColor: "#0b0c0e" },
    // The app needs the network and nothing else.
    permissions: ["android.permission.INTERNET"],
    blockedPermissions: [
      "android.permission.READ_EXTERNAL_STORAGE",
      "android.permission.WRITE_EXTERNAL_STORAGE",
      "android.permission.SYSTEM_ALERT_WINDOW",
      "android.permission.VIBRATE",
      "android.permission.USE_BIOMETRIC",
      "android.permission.USE_FINGERPRINT",
    ],
  },
  plugins: [
    "expo-router",
    ["expo-splash-screen", { image: "./assets/splash.png", imageWidth: 160, backgroundColor: "#0b0c0e" }],
    ["expo-sqlite", { useSQLCipher: true }],
    ["expo-secure-store", { configureAndroidBackup: true, faceIDPermission: false }],
    "expo-localization",
    "expo-sharing",
    "expo-status-bar",
    ["expo-build-properties", { android: { usesCleartextTraffic: development } }],
  ],
  extra: {
    variant: name,
    build: BUILD_NUMBER,
    siteUrl: variant.siteUrl,
    apiUrl,
    nativeRequests: variant.nativeRequests,
    onlineCosts: variant.onlineCosts,
    siteDownload: variant.siteDownload,
    projectBrief: variant.projectBrief,
    contactDomain: variant.contactDomain,
  },
};

export default config;
