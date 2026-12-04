"use server";

import { updateTag } from "next/cache";
import { z } from "zod";
import { getViewer } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

export type LearningResult = { ok: true } | { ok: false; error: "auth" | "denied" | "error" };

const uuid = z.uuid();

/** Self-enrolment: the database allows it only for free courses or an active subscription. */
export async function enrollAction(courseId: string): Promise<LearningResult> {
  const viewer = await getViewer();
  if (!viewer || viewer.status !== "active") return { ok: false, error: "auth" };
  if (!uuid.safeParse(courseId).success) return { ok: false, error: "error" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("enroll_in_course", { _course_id: courseId });
  if (error) return { ok: false, error: error.code === "42501" ? "denied" : "error" };
  updateTag(`learner:${viewer.id}`);
  return { ok: true };
}

/**
 * Marks a lesson as completed. RLS only accepts progress on content the
 * student may view; points and achievements are awarded by database triggers
 * (once per lesson). Free/subscription courses are joined automatically.
 */
export async function completeLessonAction(courseId: string, lessonId: string): Promise<LearningResult> {
  const viewer = await getViewer();
  if (!viewer || viewer.status !== "active") return { ok: false, error: "auth" };
  if (!uuid.safeParse(courseId).success || !uuid.safeParse(lessonId).success) return { ok: false, error: "error" };
  const supabase = await createClient();
  // Insert or update separately: students may only update the progress columns.
  const { data: existing } = await supabase
    .from("lesson_progress")
    .select("status")
    .eq("student_id", viewer.id)
    .eq("lesson_id", lessonId)
    .maybeSingle();
  const { error } = existing
    ? existing.status === "completed"
      ? { error: null }
      : await supabase.from("lesson_progress").update({ status: "completed" }).eq("student_id", viewer.id).eq("lesson_id", lessonId)
    : await supabase.from("lesson_progress").insert({ lesson_id: lessonId, course_id: courseId, status: "completed" });
  if (error) return { ok: false, error: error.code === "42501" ? "denied" : "error" };
  await supabase.rpc("enroll_in_course", { _course_id: courseId });
  updateTag(`learner:${viewer.id}`);
  return { ok: true };
}
