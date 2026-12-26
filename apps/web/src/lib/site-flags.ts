/**
 * Switches read at runtime, so that one image fits every environment. Prerendered pages ask `/api/site-flags`
 * (lib/use-site-flags.ts); server code calls `siteFlags()`. Everything is off unless it is set to exactly "true".
 */
export interface SiteFlags {
  /** Tool results attached to an enquiry (docs/PROJECT_BRIEF.md). The API has the same switch. */
  projectBrief: boolean;
  /** The three demonstrations with branches (docs/AI_DEMONSTRATIONS.md). The API has the same switch. */
  demoFlows: boolean;
  /** The studio's own projects at /proekti (docs/OWN_PROJECTS.md). The API only lists it. */
  ownProjects: boolean;
  /** Total cost of a project with its support: /tseni and the configurator result. The API only lists it (docs/CONTROL_PANEL.md). */
  totalCost: boolean;
  /** Care plan guide on /paketi. The API only lists it. */
  careGuide: boolean;
}

export const NO_FLAGS: SiteFlags = { projectBrief: false, demoFlows: false, ownProjects: false, totalCost: false, careGuide: false };

export function siteFlags(): SiteFlags {
  return {
    projectBrief: process.env.PROJECT_BRIEF_ENABLED === "true",
    demoFlows: process.env.DEMO_FLOWS_ENABLED === "true",
    ownProjects: process.env.OWN_PROJECTS_ENABLED === "true",
    totalCost: process.env.TOTAL_COST_ENABLED === "true",
    careGuide: process.env.CARE_GUIDE_ENABLED === "true",
  };
}
