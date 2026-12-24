import type { Locale } from "@/core/content";
import { LIMITS, looksLikeSecret } from "@/core/generated/contact-validation";
import { type Http, request } from "@/data/http";

/** Server rules (apps/api/app/config.py, spam.py): a token is valid from 3 s to 2 h after it was issued. */
export const TOKEN_MIN_MS = 3_500;
export const TOKEN_MAX_MS = 100 * 60_000;
export const MAX_LINKS = 3;

export interface FormToken { token: string; receivedAt: number }

export type SubmitResult =
  | { kind: "accepted"; reference: string }
  /** The POST left the phone and no usable answer came back: the request may exist. */
  | { kind: "unknown" }
  /** Certain: nothing was sent or the server recorded nothing. */
  | { kind: "offline" | "token" | "spam" | "rejected" }
  | { kind: "rate"; retryAfter: number | null }
  | { kind: "invalid"; fields: Record<string, string> };

export async function fetchFormToken(http: Http, locale: Locale, now = Date.now): Promise<FormToken | SubmitResult> {
  const response = await request(http, "GET", "/api/public/form-token", locale);
  const token = response.kind === "response" && response.status === 200 ? (response.body as { token?: unknown } | null)?.token : undefined;
  if (typeof token === "string" && token) return { token, receivedAt: now() };
  if (response.kind === "response" && response.status === 429) return { kind: "rate", retryAfter: response.retryAfter };
  return { kind: "offline" };
}

export async function submitRequest(http: Http, payload: Record<string, unknown>, locale: Locale): Promise<SubmitResult> {
  const response = await request(http, "POST", "/api/public/quote-requests", locale, payload);
  if (response.kind !== "response") return { kind: "unknown" };
  const body = (response.body ?? {}) as { reference?: unknown; status?: unknown; code?: unknown; errors?: { field?: string | null; message?: string }[] };
  const { status } = response;
  if (status >= 200 && status < 300) {
    // A 2xx without the agreed fields is not a confirmation.
    return typeof body.reference === "string" && body.reference && body.status === "received" ? { kind: "accepted", reference: body.reference } : { kind: "unknown" };
  }
  if (status === 429) return { kind: "rate", retryAfter: response.retryAfter };
  if (status === 422) {
    const fields: Record<string, string> = {};
    for (const error of Array.isArray(body.errors) ? body.errors : []) if (error.field && !fields[error.field]) fields[error.field] = error.message ?? "";
    return { kind: "invalid", fields };
  }
  if (status === 400) return { kind: body.code === "form_token_invalid" ? "token" : body.code === "spam_suspected" ? "spam" : "rejected" };
  if (status >= 400 && status < 500) return { kind: "rejected" };
  // 5xx: the failure may have happened after the row was written.
  return { kind: "unknown" };
}

/** Obtains a token that is old enough and not expired, then sends exactly once. */
export async function sendOnce(options: {
  http: Http;
  locale: Locale;
  token: FormToken | null;
  payload: (token: string) => Record<string, unknown>;
  now?: () => number;
  wait?: (ms: number) => Promise<void>;
  /** Called right before the POST, so the state survives if the app is closed. */
  onPosting?: () => void;
}): Promise<SubmitResult> {
  const now = options.now ?? Date.now;
  const wait = options.wait ?? ((ms) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  let token = options.token;
  if (!token || now() - token.receivedAt > TOKEN_MAX_MS) {
    const fresh = await fetchFormToken(options.http, options.locale, now);
    if ("kind" in fresh) return fresh;
    token = fresh;
  }
  const age = now() - token.receivedAt;
  if (age < TOKEN_MIN_MS) await wait(TOKEN_MIN_MS - age);
  options.onPosting?.();
  return submitRequest(options.http, options.payload(token.token), options.locale);
}

export type MessageIssue = { kind: "short"; min: number } | { kind: "long"; over: number } | { kind: "links" } | { kind: "secret" };
/** Python counts code points and strips whitespace; so does this, or an emoji would change the limit. */
export const messageLength = (text: string) => Array.from(text.trim()).length;
export function messageIssue(text: string): MessageIssue | null {
  const length = messageLength(text);
  if (length < LIMITS.message.min) return { kind: "short", min: LIMITS.message.min };
  if (length > LIMITS.message.max) return { kind: "long", over: length - LIMITS.message.max };
  if ((text.match(/https?:\/\/|www\./gi) ?? []).length > MAX_LINKS) return { kind: "links" };
  if (looksLikeSecret(text)) return { kind: "secret" };
  return null;
}
