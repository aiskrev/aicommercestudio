import { cookies } from "next/headers";

import type { CrmFeatures } from "@/lib/crm-today";
import { site } from "@/lib/site";

const OFF: CrmFeatures = { today: false, proposal_documents: false };

/** Which optional CRM parts are on. Anything unexpected counts as off: the screens stay as they were. */
export async function crmFeatures(): Promise<CrmFeatures> {
  const token = (await cookies()).get(site.sessionCookieName)?.value;
  if (!token) return OFF;
  try {
    const base = (process.env.API_INTERNAL_URL || "http://localhost:8000").replace(/\/$/, "");
    const response = await fetch(`${base}/api/admin/crm/features`, {
      headers: { cookie: `${site.sessionCookieName}=${encodeURIComponent(token)}` },
      cache: "no-store",
      signal: AbortSignal.timeout(3_000),
    });
    if (!response.ok) return OFF;
    const data = (await response.json()) as Partial<CrmFeatures>;
    return { today: data.today === true, proposal_documents: data.proposal_documents === true };
  } catch {
    return OFF;
  }
}
