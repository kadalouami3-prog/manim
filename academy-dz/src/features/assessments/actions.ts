"use server";

import { updateTag } from "next/cache";
import { z } from "zod";
import { getStaff, type Viewer } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { engineError, examSchema, exerciseSchema, questionPayload, questionSchema, type EngineError, type ExamInput, type ExerciseInput, type QuestionInput } from "./schemas";

/*
 * Authoring of questions, exercises and exams. Every write runs as the
 * signed-in user: Row Level Security and the exam-engine functions are the
 * real gate; these checks only give clear messages and keep bad data out.
 */

export type Result = { ok: true } | { ok: false; error: EngineError | "invalid" | "invalidExpression"; field?: string };
export type IdResult = { ok: true; id: string } | { ok: false; error: EngineError | "invalid" | "invalidExpression"; field?: string };

const uuid = z.uuid();

async function author(): Promise<Viewer | null> {
  return (await getStaff("courses.create")) ?? (await getStaff("exams.manage_all"));
}

function refreshCourse(courseId: string) {
  updateTag(`course:${courseId}`);
}

function firstIssue(error: z.ZodError) {
  const issue = error.issues[0];
  return { field: String(issue?.path[0] ?? ""), message: issue?.message ?? "" };
}

// ---------------------------------------------------------------------------
// Question bank
// ---------------------------------------------------------------------------
export async function saveQuestionAction(input: QuestionInput): Promise<IdResult> {
  if (!(await author())) return { ok: false, error: "denied" };
  const parsed = questionSchema.safeParse(input);
  if (!parsed.success) {
    const { field } = firstIssue(parsed.error);
    return { ok: false, error: "invalid", field };
  }
  const q = parsed.data;
  const supabase = await createClient();
  if (q.type === "math_expression") {
    const { data: ok } = await supabase.rpc("check_math_expression", { _expr: q.expression, _vars: [...new Set(q.variables)] });
    if (ok !== true) return { ok: false, error: "invalidExpression", field: "expression" };
  }
  const { data, error } = await supabase.rpc("save_question", { _id: q.id, _data: questionPayload(q) });
  if (error || typeof data !== "string") return { ok: false, error: engineError(error) };
  return { ok: true, id: data };
}

export async function deleteQuestionAction(questionId: string): Promise<Result> {
  if (!(await author()) || !uuid.safeParse(questionId).success) return { ok: false, error: "denied" };
  const supabase = await createClient();
  const { data, error } = await supabase.from("questions").delete().eq("id", questionId).select("id");
  // 23503: still used by an exam (exam_questions references it).
  if (error) return { ok: false, error: error.code === "23503" ? "exam_locked" : "error" };
  if (!data?.length) return { ok: false, error: "denied" };
  return { ok: true };
}

export async function checkExpressionAction(expr: string, vars: string[]): Promise<boolean> {
  if (!(await author())) return false;
  if (expr.length > 500 || !z.array(z.string().regex(/^[a-df-z]$/)).max(5).safeParse(vars).success) return false;
  const supabase = await createClient();
  const { data } = await supabase.rpc("check_math_expression", { _expr: expr, _vars: vars.length ? vars : ["x"] });
  return data === true;
}

// ---------------------------------------------------------------------------
// Exercises
// ---------------------------------------------------------------------------
export async function saveExerciseAction(input: ExerciseInput): Promise<IdResult> {
  if (!(await author())) return { ok: false, error: "denied" };
  const parsed = exerciseSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid", field: firstIssue(parsed.error).field };
  const x = parsed.data;
  const supabase = await createClient();
  const { data: course } = await supabase.from("courses").select("subject_id, level_id").eq("id", x.courseId).maybeSingle();
  if (!course) return { ok: false, error: "denied" };

  const { data: current } = x.id
    ? await supabase.from("exercises").select("solution_released_at").eq("id", x.id).eq("course_id", x.courseId).maybeSingle()
    : { data: null };
  if (x.id && !current) return { ok: false, error: "denied" };

  const row = {
    course_id: x.courseId,
    subject_id: course.subject_id,
    level_id: course.level_id,
    lesson_id: x.lessonId || null,
    chapter_id: x.chapterId || null,
    title: x.title,
    statement: x.statement,
    difficulty: x.difficulty,
    solution_visibility: x.visibility,
    solution_released_at: x.visibility === "on_release" && x.released ? (current?.solution_released_at ?? new Date().toISOString()) : null,
    status: x.published ? "published" : "draft",
  };

  let id = x.id;
  if (id) {
    const { data, error } = await supabase.from("exercises").update(row).eq("id", id).select("id");
    if (error || !data?.length) return { ok: false, error: engineError(error) };
  } else {
    const { data: last } = await supabase
      .from("exercises")
      .select("sort_order")
      .eq("course_id", x.courseId)
      .order("sort_order", { ascending: false })
      .limit(1)
      .maybeSingle();
    const { data, error } = await supabase
      .from("exercises")
      .insert({ ...row, sort_order: (last?.sort_order ?? -1) + 1 })
      .select("id")
      .single();
    if (error || !data) return { ok: false, error: engineError(error) };
    id = data.id as string;
  }

  const solution = x.solution
    ? await supabase.from("exercise_solutions").upsert({ exercise_id: id, solution: x.solution, hints: x.hints || null })
    : await supabase.from("exercise_solutions").delete().eq("exercise_id", id);
  if (solution.error) return { ok: false, error: "error" };
  refreshCourse(x.courseId);
  return { ok: true, id: id! };
}

export async function deleteExerciseAction(courseId: string, exerciseId: string): Promise<Result> {
  if (!(await author()) || !uuid.safeParse(courseId).success || !uuid.safeParse(exerciseId).success) return { ok: false, error: "denied" };
  const supabase = await createClient();
  const { data, error } = await supabase.from("exercises").delete().eq("id", exerciseId).eq("course_id", courseId).select("id");
  if (error || !data?.length) return { ok: false, error: engineError(error) };
  refreshCourse(courseId);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Exams
// ---------------------------------------------------------------------------
export async function saveExamAction(input: ExamInput): Promise<IdResult> {
  if (!(await author())) return { ok: false, error: "denied" };
  const parsed = examSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid", field: firstIssue(parsed.error).field };
  const e = parsed.data;
  const supabase = await createClient();
  const { data: course } = await supabase.from("courses").select("subject_id, level_id").eq("id", e.courseId).maybeSingle();
  if (!course) return { ok: false, error: "denied" };

  const row = {
    course_id: e.courseId,
    subject_id: course.subject_id,
    level_id: course.level_id,
    chapter_id: e.chapterId || null,
    title: e.title,
    description: e.description || null,
    kind: e.kind,
    duration_minutes: e.durationMinutes,
    opens_at: e.opensAt,
    closes_at: e.closesAt,
    max_attempts: e.maxAttempts,
    shuffle_questions: e.shuffleQuestions,
    shuffle_choices: e.shuffleChoices,
    review_mode: e.reviewMode,
    passing_score: e.passingScore,
    status: e.published ? "published" : "draft",
  };
  if (e.id) {
    const { data, error } = await supabase.from("exams").update(row).eq("id", e.id).eq("course_id", e.courseId).select("id");
    if (error || !data?.length) return { ok: false, error: engineError(error) };
    refreshCourse(e.courseId);
    return { ok: true, id: e.id };
  }
  const viewer = await author();
  const { data, error } = await supabase
    .from("exams")
    .insert({ ...row, author_id: viewer!.id })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: engineError(error) };
  refreshCourse(e.courseId);
  return { ok: true, id: data.id as string };
}

export async function deleteExamAction(courseId: string, examId: string): Promise<Result> {
  if (!(await author()) || !uuid.safeParse(courseId).success || !uuid.safeParse(examId).success) return { ok: false, error: "denied" };
  const supabase = await createClient();
  const { data, error } = await supabase.from("exams").delete().eq("id", examId).eq("course_id", courseId).select("id");
  if (error || !data?.length) return { ok: false, error: engineError(error) };
  refreshCourse(courseId);
  return { ok: true };
}

const pointsSchema = z.number().positive().max(1000);

export async function addExamQuestionAction(examId: string, questionId: string, points: number): Promise<Result> {
  if (!(await author()) || !uuid.safeParse(examId).success || !uuid.safeParse(questionId).success) return { ok: false, error: "denied" };
  if (!pointsSchema.safeParse(points).success) return { ok: false, error: "invalid" };
  const supabase = await createClient();
  const { data: last } = await supabase
    .from("exam_questions")
    .select("sort_order")
    .eq("exam_id", examId)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();
  const { error } = await supabase
    .from("exam_questions")
    .insert({ exam_id: examId, question_id: questionId, points, sort_order: (last?.sort_order ?? -1) + 1 });
  if (error) return { ok: false, error: error.code === "23505" ? "invalid" : engineError(error) };
  return { ok: true };
}

export async function removeExamQuestionAction(examId: string, examQuestionId: string): Promise<Result> {
  if (!(await author()) || !uuid.safeParse(examId).success || !uuid.safeParse(examQuestionId).success) return { ok: false, error: "denied" };
  const supabase = await createClient();
  const { data, error } = await supabase.from("exam_questions").delete().eq("id", examQuestionId).eq("exam_id", examId).select("id");
  if (error || !data?.length) return { ok: false, error: engineError(error) };
  return { ok: true };
}

export async function setExamQuestionPointsAction(examId: string, examQuestionId: string, points: number): Promise<Result> {
  if (!(await author()) || !uuid.safeParse(examId).success || !uuid.safeParse(examQuestionId).success) return { ok: false, error: "denied" };
  if (!pointsSchema.safeParse(points).success) return { ok: false, error: "invalid" };
  const supabase = await createClient();
  const { data, error } = await supabase.from("exam_questions").update({ points }).eq("id", examQuestionId).eq("exam_id", examId).select("id");
  if (error || !data?.length) return { ok: false, error: engineError(error) };
  return { ok: true };
}

export async function reorderExamQuestionsAction(examId: string, ids: string[]): Promise<Result> {
  if (!(await author()) || !uuid.safeParse(examId).success || !z.array(uuid).max(300).safeParse(ids).success) return { ok: false, error: "denied" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("reorder_exam_questions", { _exam_id: examId, _ids: ids });
  if (error) return { ok: false, error: engineError(error) };
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Grading and results
// ---------------------------------------------------------------------------
export async function gradeAnswerAction(answerId: string, points: number, feedback: string): Promise<Result> {
  if (!(await author()) || !uuid.safeParse(answerId).success) return { ok: false, error: "denied" };
  if (!Number.isFinite(points) || points < 0 || points > 1000 || feedback.length > 5000) return { ok: false, error: "invalid_points" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("grade_attempt_answer", { _attempt_answer_id: answerId, _points: points, _feedback: feedback });
  if (error) return { ok: false, error: engineError(error) };
  return { ok: true };
}

export async function publishResultsAction(examId: string): Promise<{ ok: true; notified: number } | { ok: false; error: EngineError }> {
  if (!(await author()) || !uuid.safeParse(examId).success) return { ok: false, error: "denied" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("publish_exam_results", { _exam_id: examId });
  if (error) return { ok: false, error: engineError(error) };
  return { ok: true, notified: Number(data ?? 0) };
}
