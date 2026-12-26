import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { siteFlags } from "@/lib/site-flags";
import { REFRESH_HEADER, refreshToken, SWITCHED_PAGES } from "@/lib/switch-refresh";

/** Which optional parts of the site are on. True or false only, never cached, no configuration values. */
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export function GET() {
  return NextResponse.json(siteFlags(), { headers: NO_STORE });
}

/** Only for this server itself, right after it starts (lib/switch-refresh.ts). For anybody else it does not exist. */
export function POST(request: Request) {
  const token = refreshToken();
  if (!token || request.headers.get(REFRESH_HEADER) !== token) return NextResponse.json({ code: "not_found" }, { status: 404, headers: NO_STORE });
  for (const page of SWITCHED_PAGES) revalidatePath(page, "page");
  revalidatePath("/sitemap.xml");
  return NextResponse.json({ refreshed: true }, { headers: NO_STORE });
}
