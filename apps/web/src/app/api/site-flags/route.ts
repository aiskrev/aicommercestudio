import { NextResponse } from "next/server";

import { siteFlags } from "@/lib/site-flags";

/** Which optional parts of the site are on. True or false only, never cached, no configuration values. */
export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json(siteFlags(), { headers: { "Cache-Control": "no-store" } });
}
