/**
 * Switches read at runtime, so that one image fits every environment. Prerendered pages ask `/api/site-flags`
 * (lib/use-site-flags.ts); server code calls `siteFlags()`. Everything is off unless it is set to exactly "true".
 */
export interface SiteFlags {
  /** Tool results attached to an enquiry (docs/PROJECT_BRIEF.md). The API has the same switch. */
  projectBrief: boolean;
}

export const NO_FLAGS: SiteFlags = { projectBrief: false };

export function siteFlags(): SiteFlags {
  return { projectBrief: process.env.PROJECT_BRIEF_ENABLED === "true" };
}
