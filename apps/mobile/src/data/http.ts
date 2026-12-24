export interface Http { baseUrl: string; fetch: typeof fetch; timeoutMs?: number }
export type HttpResult = { kind: "response"; status: number; body: unknown; retryAfter: number | null } | { kind: "timeout" } | { kind: "network" };

/** One attempt, never repeated here. No cookies and nothing is logged: bodies may hold contact details. */
export async function request(http: Http, method: "GET" | "POST", path: string, locale: string, body?: unknown): Promise<HttpResult> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, http.timeoutMs ?? 20_000);
  try {
    const response = await http.fetch(`${http.baseUrl}${path}`, {
      method,
      credentials: "omit",
      cache: "no-store",
      signal: controller.signal,
      headers: { Accept: "application/json", "Accept-Language": locale, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await response.text();
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      // A proxy error page is not JSON; the status is enough.
    }
    const retry = Number(response.headers.get("retry-after"));
    return { kind: "response", status: response.status, body: parsed, retryAfter: Number.isFinite(retry) && retry > 0 ? retry : null };
  } catch {
    return { kind: timedOut ? "timeout" : "network" };
  } finally {
    clearTimeout(timer);
  }
}
