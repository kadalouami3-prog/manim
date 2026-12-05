"use server";

import { updateTag } from "next/cache";
import { z } from "zod";
import { getStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export type ChapterResult = { ok: true } | { ok: false; error: "error" | "deleteBlocked" | "invalid"; field?: string };

const chapterSchema = z.object({
  id: z.uuid().optional(),
  levelId: z.uuid(),
  subjectId: z.uuid(),
  titleAr: z.string().trim().min(2).max(200),
  titleFr: z.string().trim().max(200),
  titleEn: z.string().trim().max(200),
  description: z.string().trim().max(5000),
  isPublished: z.boolean(),
  streamIds: z.array(z.uuid()).max(12),
});

export type ChapterInput = z.input<typeof chapterSchema>;

/** Creates or updates a chapter and its streams (RLS: curriculum.manage). */
export async function saveChapterAction(input: ChapterInput): Promise<ChapterResult> {
  const viewer = await getStaff("curriculum.manage");
  if (!viewer) return { ok: false, error: "error" };
  const parsed = chapterSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid", field: String(parsed.error.issues[0]?.path[0] ?? "") };
  const d = parsed.data;
  const supabase = await createClient();

  // Streams must belong to the chapter's level.
  const { data: levelStreams, error: lsError } = await supabase.from("level_streams").select("stream_id").eq("level_id", d.levelId);
  if (lsError) return { ok: false, error: "error" };
  const allowed = new Set((levelStreams ?? []).map((r) => r.stream_id));
  const streamIds = [...new Set(d.streamIds)];
  if (streamIds.some((s) => !allowed.has(s))) return { ok: false, error: "invalid", field: "streamIds" };

  const fields = {
    title_ar: d.titleAr,
    title_fr: d.titleFr || null,
    title_en: d.titleEn || null,
    description: d.description || null,
    is_published: d.isPublished,
  };

  let chapterId = d.id;
  if (chapterId) {
    const { data, error } = await supabase
      .from("chapters")
      .update(fields)
      .eq("id", chapterId)
      .eq("level_id", d.levelId)
      .eq("subject_id", d.subjectId)
      .select("id");
    if (error || !data?.length) return { ok: false, error: "error" };
    const { error: delError } = await supabase.from("chapter_streams").delete().eq("chapter_id", chapterId);
    if (delError) return { ok: false, error: "error" };
  } else {
    const { data: last } = await supabase
      .from("chapters")
      .select("sort_order")
      .eq("level_id", d.levelId)
      .eq("subject_id", d.subjectId)
      .order("sort_order", { ascending: false })
      .limit(1)
      .maybeSingle();
    const { data, error } = await supabase
      .from("chapters")
      .insert({ ...fields, level_id: d.levelId, subject_id: d.subjectId, sort_order: (last?.sort_order ?? -1) + 1, created_by: viewer.id })
      .select("id")
      .single();
    if (error || !data) return { ok: false, error: "error" };
    chapterId = data.id;
  }

  if (streamIds.length) {
    const { error } = await supabase.from("chapter_streams").insert(streamIds.map((stream_id) => ({ chapter_id: chapterId, stream_id })));
    if (error) return { ok: false, error: "error" };
  }
  updateTag("chapters");
  return { ok: true };
}

/** Deletes a chapter; the database refuses when content still points to it. */
export async function deleteChapterAction(id: string): Promise<ChapterResult> {
  if (!(await getStaff("curriculum.manage"))) return { ok: false, error: "error" };
  if (!z.uuid().safeParse(id).success) return { ok: false, error: "error" };
  const supabase = await createClient();
  const { data, error } = await supabase.from("chapters").delete().eq("id", id).select("id");
  if (error) return { ok: false, error: error.code === "23503" ? "deleteBlocked" : "error" };
  if (!data?.length) return { ok: false, error: "error" };
  updateTag("chapters");
  return { ok: true };
}

const reorderSchema = z.object({ levelId: z.uuid(), subjectId: z.uuid(), ids: z.array(z.uuid()).min(1).max(500) });

/** Saves a new chapter order in one atomic database call. */
export async function reorderChaptersAction(input: z.input<typeof reorderSchema>): Promise<ChapterResult> {
  if (!(await getStaff("curriculum.manage"))) return { ok: false, error: "error" };
  const parsed = reorderSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "error" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("reorder_chapters", {
    _level_id: parsed.data.levelId,
    _subject_id: parsed.data.subjectId,
    _ids: parsed.data.ids,
  });
  if (error) return { ok: false, error: "error" };
  updateTag("chapters");
  return { ok: true };
}
