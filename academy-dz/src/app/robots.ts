import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/env";

/** Public pages are indexed; personal and technical areas are not. */
export default function robots(): MetadataRoute.Robots {
  const base = siteUrl();
  const privateAreas = ["/dashboard", "/receipts", "/resources", "/auth", "/api"];
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [...privateAreas, ...privateAreas.map((p) => `/fr${p}`), ...privateAreas.map((p) => `/en${p}`)],
    },
    sitemap: `${base}/sitemap.xml`,
    host: base,
  };
}
