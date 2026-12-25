import { mobileRelease } from "@/lib/mobile-release";

/**
 * The lasting address of the current Android file, used by the QR code (components/layout/AppBand.tsx): a printed code keeps
 * working after a new version. The extension keeps the language redirect (proxy.ts) away from it.
 */
export const dynamic = "force-dynamic";

export function GET() {
  if (!mobileRelease) return new Response(null, { status: 404 });
  return new Response(null, {
    status: 302,
    headers: { Location: mobileRelease.url, "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
  });
}
