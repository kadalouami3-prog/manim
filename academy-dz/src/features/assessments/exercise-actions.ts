"use server";

import { updateTag } from "next/cache";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import { getStaff, getViewer, type Viewer } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { exerciseSchema, type ExerciseInput, type ExerciseValues } from "./schemas";

/*
 * Exercises: a statement, optional hints and a step-by-step solution. The
 * solution table is protected by can_view_exercise_solution (never sent to a
 * student before the teacher's rule allows it).
 */

export type Result = { ok: true } | { ok: false; error: string; field?: string };
const uuid = z.uuid();

async function author(): Promise<Viewer | null> {
  return (await getStaff("courses.create")) ?? (await getStaff("exams.manage_all"));
}

type Client = Awaited<ReturnType<typeof createClient>>;

async function checkScope(supabase: Client, x: ExerciseValues): Promise<Result | null> {
  const { data: taught } = await supabase.from("level_subjects").select("id").eq("level_id", x.levelId).eq("subject_id", x.subjectId).limit(1);
  if (!taught?.length) return { ok: false, error: "notTaught", field: "subjectId" };
  if (x.courseId) {
    const { data: course } = await supabase.from("courses").select("level_id, subject_id").eq("id", x.courseId).maybeSingle();
    if (!course) return { ok: false, error: "error", field: "courseId" };
    if (course.level_id !== x.levelId || course.subject_id !== x.subjectId) return { ok: false, error: "courseMismatch", field: "courseId" };
  }
  return null;
}

function exerciseRow(x: ExerciseValues) {
  return {
    title: x.title,
    level_id: x.levelId,
    subject_id: x.subjectId,
    chapter_id: x.chapterId || null,
    course_id: x.courseId || null,
    difficulty: x.difficulty,
    access_type: x.courseId ? "free" : x.accessType,
    solution_visibility: x.solutionVisibility,
    statement: x.statement,
    tags: x.tags,
  };
}

async function saveSolution(supabase: Client, exerciseId: string, x: ExerciseValues) {
  if (!x.solution) {
    const { error } = await supabase.from("exercise_solutions").delete().eq("exercise_id", exerciseId);
    return !error;
  }
  const { error } = await supabase
    .from("exercise_solutions")
    .upsert({ exercise_id: exerciseId, solution: x.solution, hints: x.hints || null }, { onConflict: "exercise_id" });
  return !error;
}

function parse(input: ExerciseInput) {
  const parsed = exerciseSchema.safeParse(input);
  if (parsed.success) return { data: parsed.data } as const;
  const issue = parsed.error.issues[0];
  return { error: { ok: false, error: "invalid", field: String(issue?.path[0] ?? "") } as Result } as const;
}

export async function createExerciseAction(input: ExerciseInput): Promise<Result> {
  const viewer = await author();
  if (!viewer) return { ok: false, error: "error" };
  const p = parse(input);
  if (p.error) return p.error;
  const supabase = await createClient();
  const problem = await checkScope(supabase, p.data);
  if (problem) return problem;
  const { data, error } = await supabase
    .from("exercises")
    .insert({ ...exerciseRow(p.data), author_id: viewer.id })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: "error" };
  if (!(await saveSolution(supabase, data.id, p.data))) return { ok: false, error: "error" };
  redirect({ href: `/dashboard/teacher/exercises/${data.id}`, locale: await getLocale() });
  return { ok: true };
}

export async function updateExerciseAction(exerciseId: string, input: ExerciseInput): Promise<Result> {
  if (!(await author()) || !uuid.safeParse(exerciseId).success) return { ok: false, error: "error" };
  const p = parse(input);
  if (p.error) return p.error;
  const supabase = await createClient();
  const problem = await checkScope(supabase, p.data);
  if (problem) return problem;
  const { data, error } = await supabase.from("exercises").update(exerciseRow(p.data)).eq("id", exerciseId).select("id");
  if (error || !data?.length) return { ok: false, error: "error" };
  if (!(await saveSolution(supabase, exerciseId, p.data))) return { ok: false, error: "error" };
  updateTag("exercises");
  return { ok: true };
}

export async function setExerciseStatusAction(exerciseId: string, status: "draft" | "published" | "archived"): Promise<Result> {
  if (!(await author()) || !uuid.safeParse(exerciseId).success) return { ok: false, error: "error" };
  if (!["draft", "published", "archived"].includes(status)) return { ok: false, error: "error" };
  const supabase = await createClient();
  if (status === "published") {
    const { data: solution } = await supabase.from("exercise_solutions").select("exercise_id").eq("exercise_id", exerciseId).maybeSingle();
    if (!solution) return { ok: false, error: "noSolution" };
  }
  const { data, error } = await supabase.from("exercises").update({ status }).eq("id", exerciseId).select("id");
  if (error || !data?.length) return { ok: false, error: "error" };
  updateTag("exercises");
  return { ok: true };
}

/** Publishes the solution now (visibility "on_release"). */
export async function releaseSolutionAction(exerciseId: string): Promise<Result> {
  if (!(await author()) || !uuid.safeParse(exerciseId).success) return { ok: false, error: "error" };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("exercises")
    .update({ solution_released_at: new Date().toISOString() })
    .eq("id", exerciseId)
    .select("id");
  if (error || !data?.length) return { ok: false, error: "error" };
  return { ok: true };
}

export async function deleteExerciseAction(exerciseId: string): Promise<Result> {
  if (!(await author()) || !uuid.safeParse(exerciseId).success) return { ok: false, error: "error" };
  const supabase = await createClient();
  const { data, error } = await supabase.from("exercises").delete().eq("id", exerciseId).select("id");
  if (error || !data?.length) return { ok: false, error: "error" };
  updateTag("exercises");
  redirect({ href: "/dashboard/teacher/exercises", locale: await getLocale() });
  return { ok: true };
}

/** Student self-assessment: attempted (unlocks "after attempt" solutions), solved (+points), needs help. */
export async function markExerciseAction(exerciseId: string, status: "attempted" | "solved" | "needs_help"): Promise<Result> {
  const viewer = await getViewer();
  if (!viewer || viewer.status !== "active" || !uuid.safeParse(exerciseId).success) return { ok: false, error: "error" };
  if (!["attempted", "solved", "needs_help"].includes(status)) return { ok: false, error: "error" };
  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("exercise_progress")
    .select("status")
    .eq("exercise_id", exerciseId)
    .eq("student_id", viewer.id)
    .maybeSingle();
  // "Solved" stays solved when the student only re-opens the solution.
  if (existing?.status === "solved" && status === "attempted") return { ok: true };
  const { error } = existing
    ? await supabase.from("exercise_progress").update({ status }).eq("exercise_id", exerciseId).eq("student_id", viewer.id)
    : await supabase.from("exercise_progress").insert({ exercise_id: exerciseId, status });
  if (error) return { ok: false, error: "error" };
  updateTag(`learner:${viewer.id}`);
  return { ok: true };
}
