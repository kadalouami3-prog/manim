import "server-only";
import type { ChapterOption, CourseOption } from "@/components/assessments/scope-fields";
import type { Viewer } from "@/lib/auth/session";
import { hasPermission } from "@/lib/auth/session";
import { getCurriculum } from "@/lib/data/public";
import { createClient } from "@/lib/supabase/server";
import { localized } from "@/lib/utils";

/** Everything the authoring forms need to pick a level, subject, chapter and course. */
export async function getAuthoringContext(viewer: Viewer, locale: string) {
  const supabase = await createClient();
  let coursesQuery = supabase.from("courses").select("id, title, level_id, subject_id").neq("status", "archived").order("title");
  if (!hasPermission(viewer, "courses.manage_all")) coursesQuery = coursesQuery.eq("teacher_id", viewer.id);
  const [curriculum, { data: chapters }, { data: courses }] = await Promise.all([
    getCurriculum(),
    supabase.from("chapters").select("id, level_id, subject_id, title_ar, title_fr, title_en").order("sort_order"),
    coursesQuery.limit(500),
  ]);
  return {
    curriculum,
    chapters: (chapters ?? []).map(
      (c): ChapterOption => ({ id: c.id, level_id: c.level_id, subject_id: c.subject_id, title: localized(c, "title", locale) }),
    ),
    courses: (courses ?? []) as CourseOption[],
  };
}

/** Short-lived links for private question images the viewer may read (RLS decides). */
export async function signQuestionImages(paths: (string | null | undefined)[]): Promise<Map<string, string>> {
  const unique = [...new Set(paths.filter((p): p is string => Boolean(p)))];
  const urls = new Map<string, string>();
  if (!unique.length) return urls;
  const supabase = await createClient();
  const { data } = await supabase.storage.from("question-images").createSignedUrls(unique, 60 * 60);
  for (const item of data ?? []) {
    if (item.path && item.signedUrl && !item.error) urls.set(item.path, item.signedUrl);
  }
  return urls;
}

export function excerpt(text: string, max = 160): string {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
}

/** Request time for server components (each request renders afresh). */
export function requestTime(): number {
  return Date.now();
}
