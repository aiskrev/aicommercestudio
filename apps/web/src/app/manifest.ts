import type { MetadataRoute } from "next";

import { site } from "@/lib/site";

/** Lets the site be added to a phone's home screen. The start page follows the visitor's language (proxy.ts). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: site.name,
    short_name: "A.I. Commerce",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#06101d",
    theme_color: "#06101d",
    icons: [
      { src: "/icon.png", sizes: "192x192", type: "image/png" },
      { src: "/app-icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
