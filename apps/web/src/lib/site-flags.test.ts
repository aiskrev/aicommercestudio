import { afterEach, describe, expect, it, vi } from "vitest";

import { NO_FLAGS, siteFlags, type SiteFlags } from "@/lib/site-flags";

const VARIABLES: Record<keyof SiteFlags, string> = {
  projectBrief: "PROJECT_BRIEF_ENABLED",
  demoFlows: "DEMO_FLOWS_ENABLED",
  ownProjects: "OWN_PROJECTS_ENABLED",
  totalCost: "TOTAL_COST_ENABLED",
  careGuide: "CARE_GUIDE_ENABLED",
};
const flags = Object.keys(VARIABLES) as (keyof SiteFlags)[];

afterEach(() => vi.unstubAllEnvs());

describe("switches from the environment", () => {
  it("knows every switch", () => expect(flags.sort()).toEqual(Object.keys(NO_FLAGS).sort()));

  it("is off when nothing is set", () => {
    for (const flag of flags) vi.stubEnv(VARIABLES[flag], undefined);
    expect(siteFlags()).toEqual(NO_FLAGS);
  });

  it.each(["", " ", "false", "0", "1", "yes", "on", "TRUE", "True", " true", "true ", "\"true\"", "enabled", "truee", "null"])("an unknown value is off: %j", (value) => {
    for (const flag of flags) vi.stubEnv(VARIABLES[flag], value);
    expect(siteFlags()).toEqual(NO_FLAGS);
  });

  it.each(flags)("exactly \"true\" switches on %s and nothing else", (flag) => {
    for (const other of flags) vi.stubEnv(VARIABLES[other], other === flag ? "true" : "maybe");
    expect(siteFlags()).toEqual({ ...NO_FLAGS, [flag]: true });
  });
});
