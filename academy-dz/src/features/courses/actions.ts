"use server";

import { updateTag } from "next/cache";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import { getStaff, type Viewer } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { parseVideoUrl } from "@/lib/video";
import { courseFromForm, lessonSchema, RESOURCE_TYPES, MAX_RESOURCE_BYTES, type CourseValues, type LessonInput } from "./schemas";

/*
 * Course authoring. Every write runs as the signed-in user, so Row Level
 * Security (can_manage_course) is the real gate; the checks here only give
 * clear error messages and keep invalid data out.
 */

export type Result = { ok: true } | { ok: false; error: string; field?: string };
export type FormState = { ok: boolean; error?: string; field?: string } | null;

const uuid = z.uuid();

async function author(): Promise<Viewer | null> {
  return (await getStaff("courses.create")) ?? (await getStaff("courses.manage_all"));
}

function refresh(courseId: string) {
  updateTag("courses");
  updateTag(`course:${courseId}`);
}

/** Checks the subject is taught at the level and the streams belong to it. */
async function checkCurriculum(supabase: Awaited<ReturnType<typeof createClient>>, c: CourseValues) {
  const [{ data: taught }, { data: levelStreams }, { data: level }] = await Promise.all([
    supabase.from("level_subjects").select("id").eq("level_id", c.levelId).eq("subject_id", c.subjectId).limit(1),
    supabase.from("level_streams").select("stream_id").eq("level_id", c.levelId),
    supabase.from("levels").select("exam_track").eq("id", c.levelId).maybeSingle(),
  ]);
  if (!level) return { error: "error", field: "levelId" } as const;
  if (!taught?.length) return { error: "notTaught", field: "subjectId" } as const;
  const allowed = new Set((levelStreams ?? []).map((r) => r.stream_id));
  if (c.streamIds.some((s) => !allowed.has(s))) return { error: "error", field: "streamIds" } as const;
  return { examTrack: level.exam_track as string } as const;
}

function courseRow(c: CourseValues, examTrack: string) {
  return {
    title: c.title,
    subtitle: c.subtitle || null,
    level_id: c.levelId,
    subject_id: c.subjectId,
    description: c.description || null,
    access_type: c.accessType,
    included_in_subscription: c.included,
    price_dzd: c.price,
    tags: c.tags,
    exam_track: examTrack,
  };
}

async function replaceStreams(supabase: Awaited<ReturnType<typeof createClient>>, courseId: string, streamIds: string[]) {
  const { error } = await supabase.from("course_streams").delete().eq("course_id", courseId);
  if (error) return false;
  if (!streamIds.length) return true;
  const { error: insertError } = await supabase
    .from("course_streams")
    .insert([...new Set(streamIds)].map((stream_id) => ({ course_id: courseId, stream_id })));
  return !insertError;
}

export async function createCourseAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await author();
  if (!viewer) return { ok: false, error: "error" };
  const parsed = courseFromForm(formData);
  if (!parsed.success) return { ok: false, error: "invalid", field: String(parsed.error.issues[0]?.path[0] ?? "") };
  const supabase = await createClient();
  const check = await checkCurriculum(supabase, parsed.data);
  if ("error" in check) return { ok: false, error: check.error, field: check.field };

  const { data, error } = await supabase
    .from("courses")
    .insert({ ...courseRow(parsed.data, check.examTrack), teacher_id: viewer.id })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: "error" };
  await replaceStreams(supabase, data.id, parsed.data.streamIds);
  updateTag("courses");
  redirect({ href: `/dashboard/teacher/courses/${data.id}`, locale: await getLocale() });
  return { ok: true };
}

export async function updateCourseAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await author())) return { ok: false, error: "error" };
  const courseId = String(formData.get("courseId") ?? "");
  if (!uuid.safeParse(courseId).success) return { ok: false, error: "error" };
  const parsed = courseFromForm(formData);
  if (!parsed.success) return { ok: false, error: "invalid", field: String(parsed.error.issues[0]?.path[0] ?? "") };
  const supabase = await createClient();
  const check = await checkCurriculum(supabase, parsed.data);
  if ("error" in check) return { ok: false, error: check.error, field: check.field };

  const { data, error } = await supabase.from("courses").update(courseRow(parsed.data, check.examTrack)).eq("id", courseId).select("id");
  if (error || !data?.length) return { ok: false, error: "error" };
  if (!(await replaceStreams(supabase, courseId, parsed.data.streamIds))) return { ok: false, error: "error" };
  refresh(courseId);
  return { ok: true };
}

/** Saves the cover path after the browser uploaded the image to storage, and removes the old one. */
export async function setCoverAction(courseId: string, path: string | null): Promise<Result> {
  if (!(await author()) || !uuid.safeParse(courseId).success) return { ok: false, error: "error" };
  if (path !== null && (!path.startsWith(`${courseId}/`) || path.length > 300 || path.includes(".."))) return { ok: false, error: "error" };
  const supabase = await createClient();
  const { data: current } = await supabase.from("courses").select("cover_path").eq("id", courseId).maybeSingle();
  if (!current) return { ok: false, error: "error" };
  const { data, error } = await supabase.from("courses").update({ cover_path: path }).eq("id", courseId).select("id");
  if (error || !data?.length) return { ok: false, error: "error" };
  if (current.cover_path && current.cover_path !== path) {
    await supabase.storage.from("course-covers").remove([current.cover_path]);
  }
  refresh(courseId);
  return { ok: true };
}

export async function submitForReviewAction(courseId: string, message: string): Promise<Result> {
  if (!(await author()) || !uuid.safeParse(courseId).success) return { ok: false, error: "error" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_course_for_review", { _course_id: courseId, _message: message.trim().slice(0, 2000) || null });
  if (error) return { ok: false, error: "error" };
  refresh(courseId);
  return { ok: true };
}

/** Publish (only allowed by the database when review is not required), archive, or back to draft. */
export async function setCourseStatusAction(courseId: string, status: "published" | "archived" | "draft"): Promise<Result> {
  if (!(await author()) || !uuid.safeParse(courseId).success) return { ok: false, error: "error" };
  if (!["published", "archived", "draft"].includes(status)) return { ok: false, error: "error" };
  const supabase = await createClient();
  const { data, error } = await supabase.from("courses").update({ status }).eq("id", courseId).select("id");
  if (error || !data?.length) return { ok: false, error: "error" };
  refresh(courseId);
  return { ok: true };
}

export async function deleteCourseAction(courseId: string): Promise<Result> {
  if (!(await author()) || !uuid.safeParse(courseId).success) return { ok: false, error: "error" };
  const supabase = await createClient();
  const [{ data: course }, { data: files }] = await Promise.all([
    supabase.from("courses").select("cover_path").eq("id", courseId).maybeSingle(),
    supabase.from("resources").select("storage_path").eq("course_id", courseId).not("storage_path", "is", null),
  ]);
  const { data, error } = await supabase.from("courses").delete().eq("id", courseId).select("id");
  if (error || !data?.length) return { ok: false, error: "error" };
  if (course?.cover_path) await supabase.storage.from("course-covers").remove([course.cover_path]);
  const paths = (files ?? []).map((f) => f.storage_path as string);
  if (paths.length) await supabase.storage.from("course-resources").remove(paths);
  refresh(courseId);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Sections
// ---------------------------------------------------------------------------
const titleSchema = z.string().trim().min(1).max(200);

export async function addSectionAction(courseId: string, title: string): Promise<Result> {
  if (!(await author()) || !uuid.safeParse(courseId).success) return { ok: false, error: "error" };
  const t = titleSchema.safeParse(title);
  if (!t.success) return { ok: false, error: "invalid" };
  const supabase = await createClient();
  const { data: last } = await supabase
    .from("course_sections")
    .select("sort_order")
    .eq("course_id", courseId)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { error } = await supabase.from("course_sections").insert({ course_id: courseId, title: t.data, sort_order: (last?.sort_order ?? -1) + 1 });
  if (error) return { ok: false, error: "error" };
  refresh(courseId);
  return { ok: true };
}

export async function renameSectionAction(courseId: string, sectionId: string, title: string): Promise<Result> {
  if (!(await author()) || !uuid.safeParse(courseId).success || !uuid.safeParse(sectionId).success) return { ok: false, error: "error" };
  const t = titleSchema.safeParse(title);
  if (!t.success) return { ok: false, error: "invalid" };
  const supabase = await createClient();
  const { data, error } = await supabase.from("course_sections").update({ title: t.data }).eq("id", sectionId).eq("course_id", courseId).select("id");
  if (error || !data?.length) return { ok: false, error: "error" };
  refresh(courseId);
  return { ok: true };
}

export async function deleteSectionAction(courseId: string, sectionId: string): Promise<Result> {
  if (!(await author()) || !uuid.safeParse(courseId).success || !uuid.safeParse(sectionId).success) return { ok: false, error: "error" };
  const supabase = await createClient();
  const { data, error } = await supabase.from("course_sections").delete().eq("id", sectionId).eq("course_id", courseId).select("id");
  if (error || !data?.length) return { ok: false, error: "error" };
  refresh(courseId);
  return { ok: true };
}

export async function reorderSectionsAction(courseId: string, ids: string[]): Promise<Result> {
  if (!(await author()) || !uuid.safeParse(courseId).success || !z.array(uuid).max(200).safeParse(ids).success) return { ok: false, error: "error" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("reorder_course_sections", { _course_id: courseId, _ids: ids });
  if (error) return { ok: false, error: "error" };
  refresh(courseId);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Lessons
// ---------------------------------------------------------------------------
async function nextLessonOrder(supabase: Awaited<ReturnType<typeof createClient>>, courseId: string, sectionId: string | null) {
  let q = supabase.from("lessons").select("sort_order").eq("course_id", courseId).order("sort_order", { ascending: false }).limit(1);
  q = sectionId ? q.eq("section_id", sectionId) : q.is("section_id", null);
  const { data } = await q.maybeSingle();
  return (data?.sort_order ?? -1) + 1;
}

export async function addLessonAction(
  courseId: string,
  sectionId: string | null,
  title: string,
): Promise<{ ok: true; id: string } | { ok: false; error: string }> {
  if (!(await author()) || !uuid.safeParse(courseId).success) return { ok: false, error: "error" };
  if (sectionId !== null && !uuid.safeParse(sectionId).success) return { ok: false, error: "error" };
  const t = titleSchema.safeParse(title);
  if (!t.success) return { ok: false, error: "invalid" };
  const supabase = await createClient();
  const sort_order = await nextLessonOrder(supabase, courseId, sectionId);
  const { data, error } = await supabase
    .from("lessons")
    .insert({ course_id: courseId, section_id: sectionId, title: t.data, sort_order })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: "error" };
  refresh(courseId);
  return { ok: true, id: data.id };
}

export async function reorderLessonsAction(courseId: string, sectionId: string | null, ids: string[]): Promise<Result> {
  if (!(await author()) || !uuid.safeParse(courseId).success || !z.array(uuid).max(500).safeParse(ids).success) return { ok: false, error: "error" };
  if (sectionId !== null && !uuid.safeParse(sectionId).success) return { ok: false, error: "error" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("reorder_course_lessons", { _course_id: courseId, _section_id: sectionId, _ids: ids });
  if (error) return { ok: false, error: "error" };
  refresh(courseId);
  return { ok: true };
}

export async function saveLessonAction(input: LessonInput): Promise<Result> {
  if (!(await author())) return { ok: false, error: "error" };
  const parsed = lessonSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid", field: String(parsed.error.issues[0]?.path[0] ?? "") };
  const d = parsed.data;
  let video: { provider: string; ref: string } | null = null;
  if (d.videoUrl) {
    video = parseVideoUrl(d.videoUrl);
    if (!video) return { ok: false, error: "videoInvalid", field: "videoUrl" };
  }
  const supabase = await createClient();
  const { data: current } = await supabase.from("lessons").select("section_id").eq("id", d.lessonId).eq("course_id", d.courseId).maybeSingle();
  if (!current) return { ok: false, error: "error" };
  const sectionId = d.sectionId || null;

  const fields: Record<string, unknown> = {
    title: d.title,
    summary: d.summary || null,
    section_id: sectionId,
    chapter_id: d.chapterId || null,
    duration_seconds: d.durationMinutes === null ? null : d.durationMinutes * 60,
    status: d.published ? "published" : "draft",
    is_free_preview: d.freePreview,
    has_video: video !== null,
  };
  if (sectionId !== current.section_id) fields.sort_order = await nextLessonOrder(supabase, d.courseId, sectionId);

  const { data, error } = await supabase.from("lessons").update(fields).eq("id", d.lessonId).eq("course_id", d.courseId).select("id");
  if (error || !data?.length) return { ok: false, error: "error" };
  const { error: contentError } = await supabase.from("lesson_contents").upsert({
    lesson_id: d.lessonId,
    body: d.body || null,
    video_provider: video?.provider ?? null,
    video_ref: video?.ref ?? null,
  });
  if (contentError) return { ok: false, error: "error" };
  refresh(d.courseId);
  return { ok: true };
}

export async function deleteLessonAction(courseId: string, lessonId: string): Promise<Result> {
  if (!(await author()) || !uuid.safeParse(courseId).success || !uuid.safeParse(lessonId).success) return { ok: false, error: "error" };
  const supabase = await createClient();
  const { data: files } = await supabase.from("resources").select("storage_path").eq("lesson_id", lessonId).not("storage_path", "is", null);
  const { data, error } = await supabase.from("lessons").delete().eq("id", lessonId).eq("course_id", courseId).select("id");
  if (error || !data?.length) return { ok: false, error: "error" };
  const paths = (files ?? []).map((f) => f.storage_path as string);
  if (paths.length) await supabase.storage.from("course-resources").remove(paths);
  refresh(courseId);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Resources (files are uploaded by the browser straight to protected storage)
// ---------------------------------------------------------------------------
const resourceSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("file"),
    courseId: z.uuid(),
    lessonId: z.uuid().nullable(),
    title: z.string().trim().min(1).max(200),
    storagePath: z.string().min(3).max(500),
    mimeType: z.string().max(100),
    sizeBytes: z.number().int().min(0).max(MAX_RESOURCE_BYTES),
  }),
  z.object({
    type: z.literal("link"),
    courseId: z.uuid(),
    lessonId: z.uuid().nullable(),
    title: z.string().trim().min(1).max(200),
    url: z.url({ protocol: /^https$/ }).max(1000),
  }),
]);

export async function addResourceAction(input: z.input<typeof resourceSchema>): Promise<Result> {
  const viewer = await author();
  if (!viewer) return { ok: false, error: "error" };
  const parsed = resourceSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const r = parsed.data;
  const supabase = await createClient();
  const { data: last } = await supabase
    .from("resources")
    .select("sort_order")
    .eq("course_id", r.courseId)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  const base = { course_id: r.courseId, lesson_id: r.lessonId, title: r.title, created_by: viewer.id, sort_order: (last?.sort_order ?? -1) + 1 };

  if (r.type === "file") {
    const kind = RESOURCE_TYPES[r.mimeType];
    if (!kind || !r.storagePath.startsWith(`${r.courseId}/`) || r.storagePath.includes("..")) {
      await supabase.storage.from("course-resources").remove([r.storagePath]);
      return { ok: false, error: "invalid" };
    }
    const { error } = await supabase
      .from("resources")
      .insert({ ...base, kind, storage_path: r.storagePath, mime_type: r.mimeType, size_bytes: r.sizeBytes });
    if (error) {
      await supabase.storage.from("course-resources").remove([r.storagePath]);
      return { ok: false, error: "error" };
    }
  } else {
    const { error } = await supabase.from("resources").insert({ ...base, kind: "link", external_url: r.url });
    if (error) return { ok: false, error: "error" };
  }
  refresh(r.courseId);
  return { ok: true };
}

export async function deleteResourceAction(courseId: string, resourceId: string): Promise<Result> {
  if (!(await author()) || !uuid.safeParse(courseId).success || !uuid.safeParse(resourceId).success) return { ok: false, error: "error" };
  const supabase = await createClient();
  const { data, error } = await supabase.from("resources").delete().eq("id", resourceId).eq("course_id", courseId).select("storage_path");
  if (error || !data?.length) return { ok: false, error: "error" };
  if (data[0].storage_path) await supabase.storage.from("course-resources").remove([data[0].storage_path]);
  refresh(courseId);
  return { ok: true };
}
