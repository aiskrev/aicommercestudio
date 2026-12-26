import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Portal } from "@/components/portal/Portal";
import { portalBg, portalDictionaries, portalEn } from "@/i18n/portal";

const respond = (status: number, body: unknown = {}) => new Response(status === 204 ? null : JSON.stringify(body), { status });

afterEach(() => vi.unstubAllGlobals());

describe("client portal", () => {
  it("shows that the portal is not open when the API answers 404", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => respond(404, { code: "not_found" })));
    render(<Portal t={portalEn} locale="en" />);
    expect(await screen.findByTestId("portal-unavailable")).toHaveTextContent(portalEn.unavailable);
  });

  it("signs in with password, then the second factor, and shows read-only data with the not-connected note", async () => {
    let verified = false;
    const calls: { url: string; init?: RequestInit }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        calls.push({ url, init });
        if (url.endsWith("/login")) return respond(200, { mfa_required: true });
        if (url.endsWith("/login/mfa")) {
          verified = true;
          return respond(200, { mfa_required: false });
        }
        if (!verified) return respond(401, { code: url.endsWith("/dashboard") ? "portal_unauthorized" : "x" });
        if (url.endsWith("/dashboard")) return respond(200, { organization: "Tenant A", agents_by_status: { active: 1 }, open_incidents: 0, evaluations: 1, telemetry: { connected: false } });
        if (url.endsWith("/agents")) return respond(200, [{ name: "Support", status: "active", environment: "production", approved_version: 2 }]);
        if (url.endsWith("/evaluations")) return respond(200, [{ agent: "Support", dataset: "Basics", dataset_version: 1, agent_version: 2, passed: 4, total: 4, simulated: true, finished_at: "2026-11-03T10:00:00Z" }]);
        return respond(200, []);
      }),
    );
    const user = userEvent.setup();
    render(<Portal t={portalEn} locale="en" />);
    await user.type(await screen.findByLabelText(portalEn.email), "client@example.com");
    await user.type(screen.getByLabelText(portalEn.password), "Client-Portal-2026");
    await user.click(screen.getByRole("button", { name: portalEn.signIn }));
    await user.type(await screen.findByLabelText(portalEn.code), "123456");
    await user.click(screen.getByRole("button", { name: portalEn.verify }));
    expect(await screen.findByTestId("portal-organization")).toHaveTextContent("Tenant A");
    expect(screen.getByTestId("portal-not-connected")).toHaveTextContent(portalEn.notConnected);
    expect(screen.getByTestId("portal-evaluations")).toHaveTextContent(portalEn.simulated);
    // No request carries an organisation id: the tenant comes from the session cookie.
    await waitFor(() => expect(calls.length).toBeGreaterThan(4));
    expect(calls.every((c) => !/organization/.test(c.url))).toBe(true);
    // The state-changing requests send the CSRF header.
    const mfa = calls.find((c) => c.url.endsWith("/login/mfa"))!;
    expect(new Headers(mfa.init?.headers).has("X-CSRF-Token")).toBe(true);
  });

  describe("when the server does not answer properly", () => {
    const OFFLINE = "offline" as const;
    let status: number | typeof OFFLINE;
    let logout: number | typeof OFFLINE;
    const data = (url: string) => (url.endsWith("/dashboard") ? { organization: "Tenant A", agents_by_status: {}, open_incidents: 0, evaluations: 0, telemetry: { connected: false } } : []);
    const answer = async (url: string) => {
      const code = url.endsWith("/logout") ? logout : status;
      if (code === OFFLINE) throw new TypeError("Failed to fetch");
      return respond(code, code === 200 ? data(url) : { code: "x" });
    };
    const show = () => act(async () => void document.dispatchEvent(new Event("visibilitychange")));
    const restore = () => act(async () => void window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true })));
    const open = async () => {
      status = 200;
      logout = 204;
      vi.stubGlobal("fetch", vi.fn(answer));
      render(<Portal t={portalEn} locale="en" />);
      await screen.findByTestId("portal-organization");
    };

    it.each([500, 502, 429, 403, OFFLINE])("keeps the data on returning to the tab (%s)", async (failure) => {
      await open();
      status = failure;
      await show();
      expect(fetch).toHaveBeenCalledTimes(5);
      expect(screen.getByTestId("portal-organization")).toHaveTextContent("Tenant A");
      expect(screen.queryByTestId("portal-login")).toBeNull();
    });

    it("keeps the data when only a part of the answer fails", async () => {
      await open();
      vi.stubGlobal("fetch", vi.fn(async (url: string) => (url.endsWith("/agents") ? respond(500, { detail: "x" }) : answer(url))));
      await show();
      expect(screen.getByTestId("portal-organization")).toHaveTextContent("Tenant A");
    });

    it.each([500, 429, OFFLINE])("says so when there is nothing to show yet, and loads on another try (%s)", async (failure) => {
      status = failure;
      vi.stubGlobal("fetch", vi.fn(answer));
      render(<Portal t={portalEn} locale="en" />);
      expect(await screen.findByTestId("portal-failed")).toHaveTextContent(portalEn.loadFailedText);
      expect(screen.queryByTestId("portal-login")).toBeNull();
      status = 200;
      await userEvent.setup().click(screen.getByRole("button", { name: portalEn.retry }));
      expect(await screen.findByTestId("portal-organization")).toHaveTextContent("Tenant A");
    });

    it("does not wait for good after a page is brought back without a connection, and shows nothing of before", async () => {
      await open();
      status = OFFLINE;
      await restore();
      expect(await screen.findByTestId("portal-failed")).toBeInTheDocument();
      expect(document.body.textContent).not.toContain("Tenant A");
      status = 401;
      await userEvent.setup().click(screen.getByRole("button", { name: portalEn.retry }));
      expect(await screen.findByTestId("portal-login")).toBeInTheDocument();
    });

    it.each([
      [401, "portal-login"],
      [404, "portal-unavailable"],
    ])("still empties the page when the server refuses (%s)", async (refusal, view) => {
      await open();
      status = refusal;
      await show();
      expect(await screen.findByTestId(view)).toBeInTheDocument();
      expect(document.body.textContent).not.toContain("Tenant A");
    });

    it.each([500, OFFLINE])("does not claim a sign-out the server did not confirm (%s)", async (failure) => {
      await open();
      const user = userEvent.setup();
      logout = failure;
      await user.click(screen.getByRole("button", { name: portalEn.signOut }));
      expect(await screen.findByRole("alert")).toHaveTextContent(portalEn.signOutFailed);
      expect(screen.queryByTestId("portal-login")).toBeNull();
      logout = 204;
      await user.click(screen.getByRole("button", { name: portalEn.signOut }));
      expect(await screen.findByTestId("portal-login")).toBeInTheDocument();
      expect(screen.queryByRole("alert")).toBeNull();
      expect(document.body.textContent).not.toContain("Tenant A");
    });

    it("drops an answer that was asked for before the sign-out", async () => {
      await open();
      const late: (() => void)[] = [];
      vi.stubGlobal("fetch", vi.fn((url: string) => (url.endsWith("/logout") ? answer(url) : new Promise<Response>((resolve) => late.push(() => resolve(respond(200, data(url))))))));
      await show();
      await userEvent.setup().click(screen.getByRole("button", { name: portalEn.signOut }));
      expect(await screen.findByTestId("portal-login")).toBeInTheDocument();
      // The dashboard first, then the three lists it is followed by.
      await act(async () => late.splice(0).forEach((resolve) => resolve()));
      await act(async () => late.splice(0).forEach((resolve) => resolve()));
      expect(screen.getByTestId("portal-login")).toBeInTheDocument();
      expect(document.body.textContent).not.toContain("Tenant A");
    });
  });

  it("has the same texts in both languages", () => {
    expect(Object.keys(portalBg).sort()).toEqual(Object.keys(portalEn).sort());
    for (const dict of Object.values(portalDictionaries)) {
      for (const [key, value] of Object.entries(dict)) expect(value, key).toBeTruthy();
    }
    // English texts are English (the language switch is the only exception: it names the other language).
    const english = Object.entries(portalEn).filter(([key]) => key !== "language");
    expect(JSON.stringify(english)).not.toMatch(/[Ѐ-ӿ]/);
  });
});
