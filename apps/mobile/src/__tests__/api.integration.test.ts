import { emptyContactValues, toPayload } from "@/core/generated/contact-validation";
import { serviceKeys } from "@/core/content";
import { toBriefPayload, toItem, withItem } from "@/core/generated/project-brief";
import { briefSpec, toEnquiryBrief } from "@/features/enquiry/brief";
import { fetchTeamCosts, toTeamForm } from "@/features/team/model";
import { fetchFormToken, sendOnce, submitRequest } from "@/features/quote/submit";

/**
 * The app's own network code against the isolated API (scripts/mobile/api-up.ps1). Skipped without
 * MOBILE_API_URL; it creates test records, so it must never point at the real site.
 */
const baseUrl = process.env.MOBILE_API_URL ?? "";
if (baseUrl && !/^http:\/\/(127\.0\.0\.1|localhost|host\.docker\.internal|api)(:\d+)?$/.test(baseUrl)) throw new Error("The integration test only runs against a local API.");
const suite = baseUrl ? describe : describe.skip;
/** Every test is its own visitor, so the limit of requests per address does not decide the result. */
const octet = () => Math.floor(Math.random() * 250) + 1;
let visitor = "";
beforeEach(() => {
  visitor = `10.92.${octet()}.${octet()}`;
});

suite("isolated API", () => {
  // The Jest environment replaces fetch; Node's own HTTP client talks to the server.
  const http = { baseUrl, fetch: nodeFetch as unknown as typeof fetch };
  const values = { ...emptyContactValues("automation", "quote"), name: "Мобилен Тест", company: "Тест ООД", email: "mobile-test@example.com", message: `Тестово запитване от мобилното приложение. ${process.env.MOBILE_TEST_MARK ?? ""} 🙂`, platform: "custom", budget_range: "undisclosed", timeline: "flexible", privacy_acknowledged: true };

  test("accepts one request and returns a reference", async () => {
    const result = await sendOnce({ http, locale: "bg", token: null, payload: (token) => toPayload(values, token, "bg") });
    expect(result).toEqual({ kind: "accepted", reference: expect.stringMatching(/\S{4,}/) });
  });
  test("a repeat with the same key gives the first number; other content is refused and says so", async () => {
    const submission_key = jest.requireActual<typeof import("node:crypto")>("node:crypto").randomUUID();
    const send = (message: string) => sendOnce({ http, locale: "bg", token: null, payload: (token, accepts) => ({ ...toPayload({ ...values, message }, token, "bg"), ...(accepts.includes("submission_key") ? { submission_key } : {}) }) });
    const text = `${values.message} Повторение.`;
    const first = await send(text);
    expect(first).toEqual({ kind: "accepted", reference: expect.any(String) });
    expect(await send(text)).toEqual(first);
    expect(await send(`${text} Променено.`)).toEqual({ kind: "received" });
  });
  test("the project summary: accepted when the server names it, refused as one field when it does not", async () => {
    const inputs = { volume: 400, minutes: 12, hourly_cost: 18, coverage: 70, time_reduction: 60, review_minutes: 1, exception_rate: 5, implementation_cost: 3000, run_cost: 60, maintenance_cost: 90, horizon: 12, realization: 50 };
    const brief = [toItem(briefSpec, "roi", inputs)!, toItem(briefSpec, "readiness", { overall: 42, band: "foundation" })!].reduce(withItem, toEnquiryBrief(undefined));
    let taken = false;
    const result = await sendOnce({
      http, locale: "bg", token: null,
      onToken: (token) => { taken = token.accepts!.includes("project_brief"); },
      payload: (token) => ({ ...toPayload({ ...values, message: `${values.message} С резюме.` }, token, "bg"), project_brief: toBriefPayload(brief, briefSpec, "bg") }),
    });
    expect(result).toEqual(taken ? { kind: "accepted", reference: expect.any(String) } : { kind: "invalid", fields: { project_brief: expect.any(String) } });
  });
  test("names the wrong field, and refuses a form sent too quickly or with a false token", async () => {
    const wrong = await sendOnce({ http, locale: "bg", token: null, payload: (token) => ({ ...toPayload(values, token, "bg"), email: "не-е-имейл" }) });
    expect(wrong).toMatchObject({ kind: "invalid", fields: { email: expect.any(String) } });
    const fresh = await fetchFormToken(http, "bg");
    if ("kind" in fresh) throw new Error("no token");
    expect(await submitRequest(http, toPayload(values, fresh.token, "bg"), "bg")).toEqual({ kind: "token" });
    expect(await submitRequest(http, toPayload(values, "invented", "bg"), "bg")).toEqual({ kind: "token" });
  });
  test("every service the app offers is known to the API", async () => {
    const response = (await nodeFetch(`${baseUrl}/openapi.json`)) as { ok: boolean; json(): Promise<unknown> };
    if (!response.ok) return;
    const text = JSON.stringify(await response.json());
    for (const key of [...serviceKeys, "other"]) expect(text).toContain(`"${key}"`);
  });
  test("team costs", async () => {
    const config = toTeamForm({ context: { industry: "ecommerce", size: "s1_10", leadDepartment: "support", challenge: "slow_response", volume: "v100_1k" }, departments: ["support"], chosen: ["customer_support"], agents: {}, deployment: "managed_cloud", operations: "shared" });
    const result = await fetchTeamCosts(http, config, "bg");
    expect(result).toMatchObject({ ok: true, costs: { implementationCost: expect.any(Number), version: expect.any(String) } });
  });
});

async function nodeFetch(url: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}) {
  const { request } = jest.requireActual<typeof import("node:http")>("node:http");
  return new Promise((resolve, reject) => {
    const req = request(url, { method: init.method ?? "GET", headers: { ...init.headers, "X-Forwarded-For": visitor } }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        resolve({ ok: (res.statusCode ?? 0) < 300, status: res.statusCode, headers: { get: (k: string) => (res.headers[k.toLowerCase()] as string) ?? null }, text: async () => text, json: async () => JSON.parse(text) });
      });
    });
    req.on("error", reject);
    req.end(init.body);
  });
}
