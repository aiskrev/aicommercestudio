/** Browser-side client for the public API (same-origin, proxied to FastAPI by app/api/[...path]). */

export type SubmitResult =
  | { ok: true; reference: string; message: string }
  | { ok: false; kind: "validation"; message: string; fieldErrors: Record<string, string> }
  | { ok: false; kind: "rejected" | "rate_limited" | "network" | "server"; message?: string };

export async function fetchFormToken(): Promise<string> {
  try {
    const response = await fetch("/api/public/form-token", { cache: "no-store" });
    if (!response.ok) return "";
    const data = (await response.json()) as { token?: string };
    return data.token ?? "";
  } catch {
    return "";
  }
}

/** The form token with what this API accepts; an older API answers with the token only. */
export interface FormAccess {
  token: string;
  companyRequired: boolean;
  accepts: string[];
}

export async function fetchFormAccess(): Promise<FormAccess> {
  try {
    const response = await fetch("/api/public/form-token", { cache: "no-store" });
    if (response.ok) {
      const data = (await response.json()) as { token?: string; company_required?: boolean; accepts?: unknown };
      return {
        token: data.token ?? "",
        companyRequired: data.company_required !== false,
        accepts: Array.isArray(data.accepts) ? data.accepts.filter((v): v is string => typeof v === "string") : [],
      };
    }
  } catch {
    // The form still opens; sending will explain the problem.
  }
  return { token: "", companyRequired: true, accepts: [] };
}

/** How long to wait for an answer before the visitor can try again (the repeat cannot create a second enquiry). */
export const SUBMIT_TIMEOUT_MS = 30_000;

export async function submitLead(
  payload: Record<string, unknown>,
  endpoint = "/api/public/leads",
  locale = "bg",
): Promise<SubmitResult> {
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      // The API returns validation and error messages in this language (bg or en).
      headers: { "Content-Type": "application/json", "Accept-Language": locale },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(SUBMIT_TIMEOUT_MS),
    });
  } catch {
    return { ok: false, kind: "network" };
  }

  const data = (await response.json().catch(() => ({}))) as {
    reference?: string;
    message?: string;
    detail?: string;
    errors?: { field: string | null; message: string }[];
  };

  if (response.status === 201 && data.reference) {
    return { ok: true, reference: data.reference, message: data.message ?? "" };
  }
  if (response.status === 422) {
    const fieldErrors: Record<string, string> = {};
    for (const error of data.errors ?? []) {
      if (error.field && !fieldErrors[error.field]) fieldErrors[error.field] = error.message;
    }
    return { ok: false, kind: "validation", message: data.detail ?? "", fieldErrors };
  }
  if (response.status === 429) return { ok: false, kind: "rate_limited" };
  if (response.status === 400 || response.status === 403 || response.status === 409) {
    return { ok: false, kind: "rejected", message: data.detail };
  }
  return { ok: false, kind: "server" };
}
