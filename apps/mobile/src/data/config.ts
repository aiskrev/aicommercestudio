import Constants from "expo-constants";

import { publicData } from "@/core/content";

interface Extra { variant: "development" | "preview" | "production"; build: number; siteUrl: string; apiUrl: string; nativeRequests: boolean; onlineCosts: boolean; siteDownload: boolean; projectBrief: boolean; contactDomain: string }
const extra = (Constants.expoConfig?.extra ?? {}) as Partial<Extra>;

/** Public values only: everything here can be read from the installed app. */
export const appConfig: Extra & { version: string; contactEmail: string } = {
  variant: extra.variant ?? "development",
  build: extra.build ?? 0,
  siteUrl: extra.siteUrl ?? "",
  apiUrl: extra.apiUrl ?? "",
  nativeRequests: extra.nativeRequests ?? false,
  onlineCosts: extra.onlineCosts ?? false,
  // The Android file comes from the website and is not updated by a store. Must be false in a build for Google Play.
  siteDownload: extra.siteDownload ?? false,
  // Results chosen for a request (docs/PROJECT_BRIEF.md). Off in the public build until the owner approves it.
  projectBrief: extra.projectBrief ?? false,
  contactDomain: extra.contactDomain ?? publicData.company.plannedDomain,
  version: Constants.expoConfig?.version ?? "0",
  // Same rule as the website (lib/company.ts): the mailbox follows the configured domain.
  contactEmail: `${publicData.company.contactEmail.split("@")[0]}@${extra.contactDomain ?? publicData.company.plannedDomain}`,
};
