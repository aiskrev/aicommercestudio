import { CONFIGURATOR_MODEL_VERSION, type ConfiguratorAnswers, type ConfiguratorReview } from "@/lib/configurator";

/**
 * Browser client of the project configurator (same-origin, proxied to FastAPI). Only enumerated answers are sent
 * for a review; the server computes everything, including every amount. Contact details are sent only with an
 * explicit quote request.
 */
export type ReviewResult =
  | { ok: true; review: ConfiguratorReview }
  | { ok: false; kind: "unsupported"; rules: string[] }
  /** `unavailable` = switched off, also when that happened after the page was opened. */
  | { ok: false; kind: "stale" | "rate_limited" | "unavailable" | "failed" };

/** A request that hangs must end in a message with a way on, not in an endless "calculating". */
export const REQUEST_TIMEOUT_MS = 15_000;

async function post(path: string, body: unknown, headers: Record<string, string> = {}): Promise<Response | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...headers },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: controller.signal,
    });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function reviewConfiguration(answers: ConfiguratorAnswers): Promise<ReviewResult> {
  const response = await post("/api/public/configurator/review", { model_version: CONFIGURATOR_MODEL_VERSION, answers });
  if (!response) return { ok: false, kind: "failed" };
  const data = (await response.json().catch(() => ({}))) as { code?: string; errors?: { type?: string }[] } & Partial<ConfiguratorReview>;
  if (response.ok && data.package) return { ok: true, review: data as ConfiguratorReview };
  if (response.status === 422 && data.code === "unsupported_combination") {
    return { ok: false, kind: "unsupported", rules: (data.errors ?? []).map((error) => error.type ?? "").filter(Boolean) };
  }
  if (response.status === 422 && (data.errors ?? []).some((error) => error.type === "configurator_model")) return { ok: false, kind: "stale" };
  if (response.status === 429) return { ok: false, kind: "rate_limited" };
  if (response.status === 404) return { ok: false, kind: "unavailable" };
  return { ok: false, kind: "failed" };
}

export interface QuoteContact {
  name: string;
  email: string;
  company: string;
  phone: string;
  goals: string;
  special_requirements: string;
  privacy_acknowledged: boolean;
  marketing_consent: boolean;
  website: string;
}

export type SubmitResult =
  | { ok: true; reference: string }
  | { ok: false; kind: "validation"; fieldErrors: Record<string, string> }
  | { ok: false; kind: "unsupported" | "stale" | "rate_limited" | "token" | "spam" | "unavailable" | "prices_changed" | "failed" };

/**
 * `submissionId` is created once per review, so a repeated click or a retry returns the same lead. `scheduleVersion` is
 * the price schedule of the guide the visitor read: with other prices the server asks to look again (409).
 */
export async function submitConfiguration(
  answers: ConfiguratorAnswers,
  contact: QuoteContact,
  submissionId: string,
  formToken: string,
  locale: string,
  scheduleVersion?: string,
): Promise<SubmitResult> {
  const response = await post(
    "/api/public/configurator/submissions",
    {
      model_version: CONFIGURATOR_MODEL_VERSION,
      answers,
      submission_id: submissionId,
      locale,
      form_token: formToken,
      ...(scheduleVersion ? { schedule_version: scheduleVersion } : {}),
      ...contact,
    },
    { "Accept-Language": locale },
  );
  if (!response) return { ok: false, kind: "failed" };
  const data = (await response.json().catch(() => ({}))) as { reference?: string; code?: string; errors?: { field: string | null; message: string; type?: string }[] };
  if ((response.status === 201 || response.status === 200) && data.reference) return { ok: true, reference: data.reference };
  if (response.status === 422 && data.code === "unsupported_combination") return { ok: false, kind: "unsupported" };
  if (response.status === 422 && (data.errors ?? []).some((error) => error.type === "configurator_model")) return { ok: false, kind: "stale" };
  if (response.status === 422) {
    const fieldErrors: Record<string, string> = {};
    for (const error of data.errors ?? []) if (error.field && !fieldErrors[error.field]) fieldErrors[error.field] = error.message;
    return { ok: false, kind: "validation", fieldErrors };
  }
  if (response.status === 429) return { ok: false, kind: "rate_limited" };
  if (response.status === 409 && data.code === "price_schedule_changed") return { ok: false, kind: "prices_changed" };
  if (response.status === 404) return { ok: false, kind: "unavailable" };
  if (response.status === 400 && data.code === "form_token_invalid") return { ok: false, kind: "token" };
  if (response.status === 400 && data.code === "spam_suspected") return { ok: false, kind: "spam" };
  return { ok: false, kind: "failed" };
}
