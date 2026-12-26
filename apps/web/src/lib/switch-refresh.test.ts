// @vitest-environment node
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const revalidatePath = vi.hoisted(() => vi.fn());
vi.mock("next/cache", () => ({ revalidatePath }));

import { POST } from "@/app/api/site-flags/route";
import { REFRESH_HEADER, refreshSwitchedPages, refreshToken, SWITCHED_PAGES } from "@/lib/switch-refresh";

const post = (token?: string) => POST(new Request("http://127.0.0.1/api/site-flags", { method: "POST", headers: token ? { [REFRESH_HEADER]: token } : {} }));

beforeEach(() => {
  delete (globalThis as { __switchRefresh?: string }).__switchRefresh;
  revalidatePath.mockReset();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("pages with optional parts", () => {
  it("does nothing while every switch is off, and the route does not exist", async () => {
    const call = vi.fn();
    vi.stubGlobal("fetch", call);
    expect(await refreshSwitchedPages()).toBe(false);
    expect(call).not.toHaveBeenCalled();
    expect(post().status).toBe(404);
    expect(post("undefined").status).toBe(404);
  });

  it("waits for the server, then makes the pages and the sitemap again exactly once", async () => {
    vi.stubEnv("TOTAL_COST_ENABLED", "true");
    vi.stubEnv("PORT", "3000");
    const call = vi.fn(async (_url: string, init: RequestInit) => POST(new Request("http://127.0.0.1/api/site-flags", init)));
    call.mockRejectedValueOnce(new Error("not listening"));
    vi.stubGlobal("fetch", call);
    expect(await refreshSwitchedPages(3, 1)).toBe(true);
    expect(call).toHaveBeenCalledTimes(2);
    expect(call.mock.calls[0][0]).toBe("http://127.0.0.1:3000/api/site-flags");
    expect(revalidatePath.mock.calls).toEqual([...SWITCHED_PAGES.map((page) => [page, "page"]), ["/sitemap.xml"]]);
  });

  it("refuses a visitor, with a wrong token too", async () => {
    vi.stubEnv("CARE_GUIDE_ENABLED", "true");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true }));
    await refreshSwitchedPages(1, 1);
    expect(post().status).toBe(404);
    expect(post("guess").status).toBe(404);
    expect(revalidatePath).not.toHaveBeenCalled();
    expect(post(refreshToken()).status).toBe(200);
  });

  it("gives up without an exception, and the pages still refresh every hour", async () => {
    vi.stubEnv("CARE_GUIDE_ENABLED", "true");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("down")));
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await refreshSwitchedPages(2, 1)).toBe(false);
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });

  it("lists exactly the prerendered pages that read a switch", () => {
    const root = path.join(process.cwd(), "src/app");
    for (const page of SWITCHED_PAGES) expect(existsSync(path.join(root, page, "page.tsx")), page).toBe(true);
    const hourly = (readdirSync(root, { recursive: true }) as string[])
      .filter((file) => file.endsWith("page.tsx") && /revalidate = 3600;/.test(readFileSync(path.join(root, file), "utf8")))
      .map((file) => `/${file.replace(/\\/g, "/").replace(/\/page\.tsx$/, "")}`);
    expect(hourly.sort()).toEqual([...SWITCHED_PAGES].sort());
  });
});
