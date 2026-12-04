import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { isSupabaseConfigured } from "@/lib/env";
import { createPublicClient } from "@/lib/supabase/public";
import { createClient } from "@/lib/supabase/server";

/*
 * Course data for the public catalogue and course pages.
 * Published data is read with the anonymous client inside `use cache`
 * (shared by every visitor, refreshed by updateTag("courses") / `course:<id>`
 * whenever a teacher or reviewer changes something). Unpublished courses are
 * only reachable through the signed-in fallback, where RLS decides.
 */

export interface CatalogCourse {
  id: string;
  title: string;
  subtitle: string | null;
  cover_path: string | null;
  level_id: string;
  subject_id: string;
  access_type: "free" | "premium";
  included_in_subscription: boolean;
  price_dzd: number | null;
  teacher_id: string;
  teacherName: string | null;
  lessonCount: number;
}

const CATALOG_FIELDS =
  "id, title, subtitle, cover_path, level_id, subject_id, access_type, included_in_subscription, price_dzd, teacher_id, published_at, lessons(count)";

type Client = ReturnType<typeof createPublicClient> | Awaited<ReturnType<typeof createClient>>;

async function teacherNames(sb: Client, ids: string[]) {
  if (!ids.length) return new Map<string, string>();
  const { data } = await sb.from("teacher_profiles").select("user_id, display_name").in("user_id", [...new Set(ids)]);
  return new Map((data ?? []).map((t) => [t.user_id as string, t.display_name as string]));
}

async function loadCatalog(levelId: string | null, subjectId: string | null, q: string): Promise<CatalogCourse[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag("courses");
  const sb = createPublicClient();
  let query = q ? sb.rpc("search_courses", { _q: q }).select(CATALOG_FIELDS) : sb.from("courses").select(CATALOG_FIELDS).order("published_at", { ascending: false });
  query = query.eq("status", "published").limit(60);
  if (levelId) query = query.eq("level_id", levelId);
  if (subjectId) query = query.eq("subject_id", subjectId);
  const { data, error } = await query;
  if (error) throw new Error(`catalog: ${error.message}`);
  const rows = (data ?? []) as unknown as (Omit<CatalogCourse, "teacherName" | "lessonCount"> & { lessons: { count: number }[] })[];
  const names = await teacherNames(sb, rows.map((r) => r.teacher_id));
  return rows.map(({ lessons, ...r }) => ({ ...r, teacherName: names.get(r.teacher_id) ?? null, lessonCount: lessons?.[0]?.count ?? 0 }));
}

/** Published courses matching the filters, or null when the database is unreachable. */
export async function getCatalog(filters: { levelId?: string | null; subjectId?: string | null; q?: string }): Promise<CatalogCourse[] | null> {
  if (!isSupabaseConfigured()) return null;
  try {
    return await loadCatalog(filters.levelId ?? null, filters.subjectId ?? null, (filters.q ?? "").trim().slice(0, 100));
  } catch (error) {
    console.error(error);
    return null;
  }
}

export interface CourseLesson {
  id: string;
  title: string;
  section_id: string | null;
  is_free_preview: boolean;
  has_video: boolean;
  duration_seconds: number | null;
  status: string;
}

export interface CourseView {
  course: {
    id: string;
    title: string;
    subtitle: string | null;
    description: string | null;
    cover_path: string | null;
    level_id: string;
    subject_id: string;
    access_type: "free" | "premium";
    included_in_subscription: boolean;
    price_dzd: number | null;
    teacher_id: string;
    status: string;
  };
  teacherName: string | null;
  streamIds: string[];
  sections: { id: string; title: string }[];
  /** In reading order: sections in order, then lessons without a section. */
  lessons: CourseLesson[];
}

async function readCourse(sb: Client, id: string): Promise<CourseView | null> {
  const [{ data: course, error }, { data: streams }, { data: sections }, { data: lessons }] = await Promise.all([
    sb
      .from("courses")
      .select("id, title, subtitle, description, cover_path, level_id, subject_id, access_type, included_in_subscription, price_dzd, teacher_id, status")
      .eq("id", id)
      .maybeSingle(),
    sb.from("course_streams").select("stream_id").eq("course_id", id),
    sb.from("course_sections").select("id, title, sort_order").eq("course_id", id).order("sort_order").order("created_at"),
    sb
      .from("lessons")
      .select("id, title, section_id, is_free_preview, has_video, duration_seconds, status, sort_order")
      .eq("course_id", id)
      .order("sort_order")
      .order("created_at"),
  ]);
  if (error) throw new Error(`course: ${error.message}`);
  if (!course) return null;
  const names = await teacherNames(sb, [course.teacher_id]);
  const sectionList = (sections ?? []).map((s) => ({ id: s.id as string, title: s.title as string }));
  const order = new Map(sectionList.map((s, i) => [s.id, i]));
  const lessonList = ((lessons ?? []) as (CourseLesson & { sort_order: number })[])
    .map((l, i) => ({ l, i }))
    .sort((a, b) => {
      const sa = a.l.section_id && order.has(a.l.section_id) ? order.get(a.l.section_id)! : Number.MAX_SAFE_INTEGER;
      const sb2 = b.l.section_id && order.has(b.l.section_id) ? order.get(b.l.section_id)! : Number.MAX_SAFE_INTEGER;
      return sa - sb2 || a.i - b.i;
    })
    .map(({ l }) => ({
      id: l.id,
      title: l.title,
      section_id: l.section_id && order.has(l.section_id) ? l.section_id : null,
      is_free_preview: l.is_free_preview,
      has_video: l.has_video,
      duration_seconds: l.duration_seconds,
      status: l.status,
    }));
  return {
    course: course as CourseView["course"],
    teacherName: names.get(course.teacher_id) ?? null,
    streamIds: (streams ?? []).map((s) => s.stream_id as string),
    sections: sectionList,
    lessons: lessonList,
  };
}

async function loadPublishedCourse(id: string): Promise<CourseView | null> {
  "use cache";
  cacheLife("minutes");
  cacheTag("courses", `course:${id}`);
  return readCourse(createPublicClient(), id);
}

/**
 * A course as the current visitor may see it: the shared published version,
 * or — for its teacher and reviewers — the unpublished version (RLS-checked).
 */
export async function getCourseView(id: string, opts: { signedIn: boolean }): Promise<CourseView | null> {
  if (!isSupabaseConfigured()) return null;
  const published = await loadPublishedCourse(id);
  if (published) return published;
  if (!opts.signedIn) return null;
  return readCourse(await createClient(), id);
}

/** The course read with the visitor's own rights (includes drafts for its teacher and reviewers). */
export async function getCourseViewAsViewer(id: string): Promise<CourseView | null> {
  if (!isSupabaseConfigured()) return null;
  return readCourse(await createClient(), id);
}
