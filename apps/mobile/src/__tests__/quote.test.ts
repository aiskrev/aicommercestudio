import { TOKEN_MAX_MS, messageIssue, messageLength, sendOnce, submitRequest } from "@/features/quote/submit";

type Reply = { status: number; body?: unknown; headers?: Record<string, string> } | "network" | "hang";
function server(...replies: Reply[]) {
  const calls: { method: string; url: string; body: unknown; headers: Record<string, string> }[] = [];
  const fetcher = jest.fn((url: string, init: RequestInit) => {
    calls.push({ method: init.method!, url, body: init.body ? JSON.parse(String(init.body)) : null, headers: init.headers as Record<string, string> });
    const reply = replies.shift();
    if (reply === "network" || reply === undefined) return Promise.reject(new TypeError("Network request failed"));
    if (reply === "hang") return new Promise((_, reject) => init.signal!.addEventListener("abort", () => reject(new Error("aborted"))));
    const text = typeof reply.body === "string" ? reply.body : JSON.stringify(reply.body ?? {});
    return Promise.resolve({ status: reply.status, text: () => Promise.resolve(text), headers: new Headers(reply.headers) });
  });
  return { calls, posts: () => calls.filter((c) => c.method === "POST"), http: { baseUrl: "http://test", fetch: fetcher as unknown as typeof fetch, timeoutMs: 20 } };
}
const accepted: Reply = { status: 201, body: { status: "received", reference: "AB12", message: "", inquiry_type: "quote" } };
const payload = (form_token: string) => ({ form_token, message: "m" });

describe("sending a request", () => {
  it("posts once, after the token is old enough", async () => {
    const s = server({ status: 200, body: { token: "t1" } }, accepted);
    const wait = jest.fn(() => Promise.resolve());
    const onPosting = jest.fn();
    await expect(sendOnce({ http: s.http, locale: "bg", token: null, payload, now: () => 1000, wait, onPosting })).resolves.toEqual({ kind: "accepted", reference: "AB12" });
    expect(wait).toHaveBeenCalledWith(3500);
    expect(onPosting).toHaveBeenCalledTimes(1);
    expect(s.posts()).toHaveLength(1);
    expect(s.posts()[0]).toMatchObject({ url: "http://test/api/public/quote-requests", body: { form_token: "t1" }, headers: { "Accept-Language": "bg" } });
  });

  it("replaces an expired token and reuses a good one", async () => {
    const old = server({ status: 200, body: { token: "new" } }, accepted);
    await sendOnce({ http: old.http, locale: "en", token: { token: "old", receivedAt: 0 }, payload, now: () => TOKEN_MAX_MS + 1, wait: () => Promise.resolve() });
    expect(old.posts()[0].body).toMatchObject({ form_token: "new" });
    const good = server(accepted);
    await sendOnce({ http: good.http, locale: "en", token: { token: "good", receivedAt: 0 }, payload, now: () => 10_000, wait: () => Promise.resolve() });
    expect(good.calls).toHaveLength(1);
  });

  it("sends nothing when there is no connection for the token", async () => {
    const s = server("network");
    const onPosting = jest.fn();
    await expect(sendOnce({ http: s.http, locale: "bg", token: null, payload, onPosting })).resolves.toEqual({ kind: "offline" });
    expect(s.posts()).toHaveLength(0);
    expect(onPosting).not.toHaveBeenCalled();
  });

  it("reports an unknown state and never repeats when the answer to the POST is lost", async () => {
    for (const reply of ["network", "hang", { status: 500 }, { status: 502, body: "<html>" }, { status: 503 }, { status: 201, body: "<html>" }, { status: 200, body: {} }] as Reply[]) {
      const s = server(reply, accepted);
      await expect(submitRequest(s.http, payload("t"), "bg")).resolves.toEqual({ kind: "unknown" });
      expect(s.calls).toHaveLength(1);
    }
  });

  it("maps every refusal to a certain state", async () => {
    const result = async (reply: Reply) => submitRequest(server(reply).http, payload("t"), "bg");
    await expect(result({ status: 400, body: { code: "form_token_invalid" } })).resolves.toEqual({ kind: "token" });
    await expect(result({ status: 400, body: { code: "spam_suspected" } })).resolves.toEqual({ kind: "spam" });
    await expect(result({ status: 403, body: { code: "origin_rejected" } })).resolves.toEqual({ kind: "rejected" });
    await expect(result({ status: 429, headers: { "retry-after": "120" } })).resolves.toEqual({ kind: "rate", retryAfter: 120 });
    await expect(result({ status: 422, body: { errors: [{ field: "email", message: "bad" }, { field: "email", message: "2" }, { field: null, message: "x" }] } })).resolves.toEqual({ kind: "invalid", fields: { email: "bad" } });
    await expect(result({ status: 422, body: "oops" })).resolves.toEqual({ kind: "invalid", fields: {} });
  });
});

describe("what the server accepts", () => {
  const now = () => 10_000;
  const base = { locale: "bg" as const, token: null, now, wait: () => Promise.resolve() };
  it("reads the optional fields from the token; an older server names none", async () => {
    const seen: (readonly string[] | undefined)[] = [];
    for (const accepts of [undefined, "submission_key", ["submission_key", 5, "project_brief"]]) {
      const s = server({ status: 200, body: { token: "t", company_required: true, accepts } }, accepted);
      await sendOnce({ ...base, http: s.http, payload: (token, fields) => ({ ...payload(token), fields }), onToken: (token) => seen.push(token.accepts) });
      expect(s.posts()[0].body).toMatchObject({ fields: seen.at(-1) });
    }
    expect(seen).toEqual([[], [], ["submission_key", "project_brief"]]);
  });
  it("can stop before anything leaves the phone", async () => {
    const s = server({ status: 200, body: { token: "t" } }, accepted);
    const onPosting = jest.fn();
    await expect(sendOnce({ ...base, http: s.http, payload, onPosting, check: (fields) => (fields.includes("project_brief") ? null : { kind: "no_brief" }) })).resolves.toEqual({ kind: "no_brief" });
    expect(s.posts()).toHaveLength(0);
    expect(onPosting).not.toHaveBeenCalled();
  });
  it("tells a repeat with other content from any other refusal", async () => {
    await expect(submitRequest(server({ status: 409, body: { code: "submission_conflict" } }).http, payload("t"), "bg")).resolves.toEqual({ kind: "received" });
    await expect(submitRequest(server({ status: 409, body: { code: "other" } }).http, payload("t"), "bg")).resolves.toEqual({ kind: "rejected" });
  });
});

describe("message limits", () => {
  it("counts like the server and never cuts", () => {
    expect(messageLength("  😀a ")).toBe(2);
    expect(messageIssue("кратко")).toEqual({ kind: "short", min: 20 });
    expect(messageIssue("я".repeat(5000))).toBeNull();
    expect(messageIssue("я".repeat(5012))).toEqual({ kind: "long", over: 12 });
    expect(messageIssue("https://a.bg ".repeat(4))).toEqual({ kind: "links" });
    expect(messageIssue("Ето данните: парола: tainaduma123")).toEqual({ kind: "secret" });
  });
});
