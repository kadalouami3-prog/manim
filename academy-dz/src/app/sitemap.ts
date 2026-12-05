import type { MetadataRoute } from "next";
import { cacheLife, cacheTag } from "next/cache";
import { siteUrl } from "@/lib/env";
import { createPublicClient } from "@/lib/supabase/public";

const LOCALES = [
  ["ar", ""],
  ["fr", "/fr"],
  ["en", "/en"],
] as const;

function entry(base: string, path: string, extra: Partial<MetadataRoute.Sitemap[number]> = {}): MetadataRoute.Sitemap[number] {
  return {
    url: `${base}${path || "/"}`,
    alternates: { languages: Object.fromEntries(LOCALES.map(([locale, prefix]) => [locale, `${base}${prefix}${path}`.replace(/^(https?:\/\/[^/]+)$/, "$1/")])) },
    ...extra,
  };
}

/** Public pages in the three languages, plus every published course (read live, refreshed with the catalogue). */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  "use cache";
  cacheLife("hours");
  cacheTag("courses");
  const base = siteUrl();
  const pages = [entry(base, "", { priority: 1 }), entry(base, "/courses", { priority: 0.9 }), entry(base, "/legal", { priority: 0.2 })];
  try {
    const { data } = await createPublicClient().from("courses").select("id, updated_at").eq("status", "published").order("updated_at", { ascending: false }).limit(5000);
    for (const c of data ?? []) pages.push(entry(base, `/courses/${c.id}`, { lastModified: c.updated_at, priority: 0.7 }));
  } catch {
    // Supabase not configured yet: the static pages are still listed.
  }
  return pages;
}
