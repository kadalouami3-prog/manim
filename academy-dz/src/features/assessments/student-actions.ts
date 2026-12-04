"use server";

import { updateTag } from "next/cache";
import { z } from "zod";
import { getViewer } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { engineError, type EngineError } from "./schemas";

/*
 * Student side of exercises and exams. Grading, timers and attempt limits are
 * enforced inside the database functions; nothing here is trusted for scoring.
 */

const uuid = z.uuid();

async function student() {
  const viewer = await getViewer();
  return viewer && viewer.status === "active" ? viewer : null;
}

export async function startAttemptAction(examId: string): Promise<{ ok: true; attemptId: string } | { ok: false; error: EngineError | "auth" }> {
  const viewer = await student();
  if (!viewer) return { ok: false, error: "auth" };
  if (!uuid.safeParse(examId).success) return { ok: false, error: "error" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("start_exam_attempt", { _exam_id: examId });
  if (error || typeof data !== "string") return { ok: false, error: engineError(error) };
  return { ok: true, attemptId: data };
}

const responseSchema = z
  .object({
    choice_ids: z.array(uuid).max(30).optional(),
    value: z.union([z.boolean(), z.string().max(60)]).optional(),
    text: z.string().max(10000).optional(),
  })
  .strict();

export async function saveAnswerAction(
  attemptId: string,
  examQuestionId: string,
  response: z.input<typeof responseSchema>,
): Promise<{ ok: true; savedAt: string } | { ok: false; error: EngineError | "auth" }> {
  const viewer = await student();
  if (!viewer) return { ok: false, error: "auth" };
  const parsed = responseSchema.safeParse(response);
  if (!uuid.safeParse(attemptId).success || !uuid.safeParse(examQuestionId).success || !parsed.success) return { ok: false, error: "error" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("save_attempt_answer", {
    _attempt_id: attemptId,
    _exam_question_id: examQuestionId,
    _response: parsed.data,
  });
  if (error) return { ok: false, error: engineError(error) };
  return { ok: true, savedAt: String(data) };
}

export async function submitAttemptAction(attemptId: string): Promise<{ ok: true } | { ok: false; error: EngineError | "auth" }> {
  const viewer = await student();
  if (!viewer) return { ok: false, error: "auth" };
  if (!uuid.safeParse(attemptId).success) return { ok: false, error: "error" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_exam_attempt", { _attempt_id: attemptId });
  if (error) return { ok: false, error: engineError(error) };
  updateTag(`learner:${viewer.id}`);
  return { ok: true };
}

const progressStatus = z.enum(["attempted", "solved", "needs_help"]);

/** Records the student's own progress on an exercise (this unlocks "after attempt" solutions). */
export async function exerciseProgressAction(exerciseId: string, status: z.input<typeof progressStatus>): Promise<{ ok: boolean }> {
  const viewer = await student();
  if (!viewer || !uuid.safeParse(exerciseId).success || !progressStatus.safeParse(status).success) return { ok: false };
  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("exercise_progress")
    .select("status")
    .eq("student_id", viewer.id)
    .eq("exercise_id", exerciseId)
    .maybeSingle();
  // "attempted" never downgrades a solved exercise.
  if (existing && (existing.status === status || (status === "attempted" && existing.status !== "attempted"))) return { ok: true };
  const { error } = existing
    ? await supabase.from("exercise_progress").update({ status }).eq("student_id", viewer.id).eq("exercise_id", exerciseId)
    : await supabase.from("exercise_progress").insert({ exercise_id: exerciseId, status });
  if (error) return { ok: false };
  updateTag(`learner:${viewer.id}`);
  return { ok: true };
}
