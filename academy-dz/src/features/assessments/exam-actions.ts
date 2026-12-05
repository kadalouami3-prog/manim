"use server";

import { updateTag } from "next/cache";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { redirect } from "@/i18n/navigation";
import { getStaff, getViewer, type Viewer } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { appendToExam } from "./exam-helpers";
import { engineError, examFromForm, type ExamValues } from "./schemas";

/*
 * Exam builder, grading (teachers) and attempts (students). Every rule that
 * matters (who may manage, when an attempt is open, grading itself) is
 * enforced by the database; these actions validate input and map errors.
 */

export type Result = { ok: true } | { ok: false; error: string; field?: string };
export type FormState = { ok: boolean; error?: string; field?: string } | null;

const uuid = z.uuid();

async function author(): Promise<Viewer | null> {
  return (await getStaff("courses.create")) ?? (await getStaff("exams.manage_all"));
}

type Client = Awaited<ReturnType<typeof createClient>>;

async function checkScope(supabase: Client, e: ExamValues) {
  const { data: taught } = await supabase.from("level_subjects").select("id").eq("level_id", e.levelId).eq("subject_id", e.subjectId).limit(1);
  if (!taught?.length) return { error: "notTaught", field: "subjectId" };
  if (e.courseId) {
    const { data: course } = await supabase.from("courses").select("level_id, subject_id").eq("id", e.courseId).maybeSingle();
    if (!course) return { error: "error", field: "courseId" };
    if (course.level_id !== e.levelId || course.subject_id !== e.subjectId) return { error: "courseMismatch", field: "courseId" };
  }
  return null;
}

function examRow(e: ExamValues) {
  return {
    title: e.title,
    description: e.description || null,
    level_id: e.levelId,
    subject_id: e.subjectId,
    chapter_id: e.chapterId || null,
    course_id: e.courseId || null,
    kind: e.kind,
    access_type: e.courseId ? "free" : e.accessType, // course exams follow the course's access
    duration_minutes: e.durationMinutes,
    max_attempts: e.maxAttempts,
    opens_at: e.opensAt,
    closes_at: e.closesAt,
    shuffle_questions: e.shuffleQuestions,
    shuffle_choices: e.shuffleChoices,
    review_mode: e.reviewMode,
    passing_score: e.passingScore,
  };
}

function invalid(parsed: ReturnType<typeof examFromForm>): FormState {
  const issue = parsed.error?.issues[0];
  return { ok: false, error: issue?.code === "custom" && issue.message !== "range" ? issue.message : "invalid", field: String(issue?.path[0] ?? "") };
}

export async function createExamAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await author();
  if (!viewer) return { ok: false, error: "error" };
  const parsed = examFromForm(formData);
  if (!parsed.success) return invalid(parsed);
  const supabase = await createClient();
  const problem = await checkScope(supabase, parsed.data);
  if (problem) return { ok: false, ...problem };
  const { data, error } = await supabase
    .from("exams")
    .insert({ ...examRow(parsed.data), author_id: viewer.id })
    .select("id")
    .single();
  if (error || !data) return { ok: false, error: "error" };
  redirect({ href: `/dashboard/teacher/exams/${data.id}`, locale: await getLocale() });
  return { ok: true };
}

export async function updateExamAction(_prev: FormState, formData: FormData): Promise<FormState> {
  if (!(await author())) return { ok: false, error: "error" };
  const examId = String(formData.get("examId") ?? "");
  if (!uuid.safeParse(examId).success) return { ok: false, error: "error" };
  const parsed = examFromForm(formData);
  if (!parsed.success) return invalid(parsed);
  const supabase = await createClient();
  const problem = await checkScope(supabase, parsed.data);
  if (problem) return { ok: false, ...problem };
  const { data, error } = await supabase.from("exams").update(examRow(parsed.data)).eq("id", examId).select("id");
  if (error || !data?.length) return { ok: false, error: "error" };
  updateTag("exams");
  return { ok: true };
}

export async function addExamQuestionsAction(examId: string, questionIds: string[]): Promise<Result> {
  if (!(await author()) || !uuid.safeParse(examId).success) return { ok: false, error: "error" };
  const ids = questionIds.filter((id) => uuid.safeParse(id).success).slice(0, 100);
  if (!ids.length) return { ok: false, error: "error" };
  return appendToExam(await createClient(), examId, ids);
}

export async function setExamQuestionPointsAction(examId: string, examQuestionId: string, points: number): Promise<Result> {
  if (!(await author()) || !uuid.safeParse(examQuestionId).success) return { ok: false, error: "error" };
  if (!Number.isFinite(points) || points <= 0 || points > 1000) return { ok: false, error: "invalid" };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("exam_questions")
    .update({ points: Math.round(points * 100) / 100 })
    .eq("id", examQuestionId)
    .eq("exam_id", examId)
    .select("id");
  if (error) return { ok: false, error: engineError(error.message) };
  if (!data?.length) return { ok: false, error: "error" };
  return { ok: true };
}

export async function removeExamQuestionAction(examId: string, examQuestionId: string): Promise<Result> {
  if (!(await author()) || !uuid.safeParse(examQuestionId).success) return { ok: false, error: "error" };
  const supabase = await createClient();
  const { data, error } = await supabase.from("exam_questions").delete().eq("id", examQuestionId).eq("exam_id", examId).select("id");
  if (error) return { ok: false, error: engineError(error.message) };
  if (!data?.length) return { ok: false, error: "error" };
  return { ok: true };
}

/** Saves the whole order (ids top to bottom). */
export async function reorderExamQuestionsAction(examId: string, orderedIds: string[]): Promise<Result> {
  if (!(await author()) || !uuid.safeParse(examId).success) return { ok: false, error: "error" };
  if (orderedIds.length > 500 || orderedIds.some((id) => !uuid.safeParse(id).success)) return { ok: false, error: "error" };
  const supabase = await createClient();
  for (const [index, id] of orderedIds.entries()) {
    const { error } = await supabase.from("exam_questions").update({ sort_order: index }).eq("id", id).eq("exam_id", examId);
    if (error) return { ok: false, error: "error" };
  }
  return { ok: true };
}

export async function setExamStatusAction(examId: string, status: "draft" | "published" | "archived"): Promise<Result> {
  if (!(await author()) || !uuid.safeParse(examId).success) return { ok: false, error: "error" };
  if (!["draft", "published", "archived"].includes(status)) return { ok: false, error: "error" };
  const supabase = await createClient();
  const { data, error } = await supabase.from("exams").update({ status }).eq("id", examId).select("id");
  if (error) return { ok: false, error: engineError(error.message) };
  if (!data?.length) return { ok: false, error: "error" };
  updateTag("exams");
  return { ok: true };
}

export async function deleteExamAction(examId: string): Promise<Result> {
  if (!(await author()) || !uuid.safeParse(examId).success) return { ok: false, error: "error" };
  const supabase = await createClient();
  const { data, error } = await supabase.from("exams").delete().eq("id", examId).select("id");
  if (error || !data?.length) return { ok: false, error: "error" };
  updateTag("exams");
  redirect({ href: "/dashboard/teacher/exams", locale: await getLocale() });
  return { ok: true };
}

export async function closeExpiredAttemptsAction(examId: string): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  if (!(await author()) || !uuid.safeParse(examId).success) return { ok: false, error: "error" };
  const { data, error } = await (await createClient()).rpc("close_expired_attempts", { _exam_id: examId });
  if (error) return { ok: false, error: "error" };
  return { ok: true, count: Number(data ?? 0) };
}

export async function regradeExamAction(examId: string): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  if (!(await author()) || !uuid.safeParse(examId).success) return { ok: false, error: "error" };
  const { data, error } = await (await createClient()).rpc("regrade_exam", { _exam_id: examId });
  if (error) return { ok: false, error: "error" };
  return { ok: true, count: Number(data ?? 0) };
}

export async function publishResultsAction(examId: string): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  if (!(await author()) || !uuid.safeParse(examId).success) return { ok: false, error: "error" };
  const { data, error } = await (await createClient()).rpc("publish_exam_results", { _exam_id: examId });
  if (error) return { ok: false, error: engineError(error.message) };
  return { ok: true, count: Number(data ?? 0) };
}

export async function gradeAnswerAction(answerId: string, points: number, feedback: string): Promise<Result> {
  if (!(await author()) || !uuid.safeParse(answerId).success) return { ok: false, error: "error" };
  if (!Number.isFinite(points)) return { ok: false, error: "invalid_points" };
  const { error } = await (await createClient()).rpc("grade_attempt_answer", {
    _attempt_answer_id: answerId,
    _points: Math.round(points * 100) / 100,
    _feedback: feedback.slice(0, 5000),
  });
  if (error) return { ok: false, error: engineError(error.message) };
  return { ok: true };
}

/* ---------------------------------------------------------------------------
 * Students
 * ------------------------------------------------------------------------- */

/** Starts (or resumes) an attempt and opens it. */
export async function startExamAction(examId: string): Promise<Result> {
  const viewer = await getViewer();
  if (!viewer || viewer.status !== "active" || !uuid.safeParse(examId).success) return { ok: false, error: "error" };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("start_exam_attempt", { _exam_id: examId });
  if (error || typeof data !== "string") return { ok: false, error: error?.code === "42501" ? "denied" : engineError(error?.message) };
  const { data: attempt } = await supabase.from("exam_attempts").select("status").eq("id", data).maybeSingle();
  const locale = await getLocale();
  // Time ran out on an earlier attempt that could not be replaced: show its result.
  if (attempt?.status !== "in_progress") redirect({ href: `/exams/${examId}/attempts/${data}`, locale });
  redirect({ href: `/exams/${examId}/take`, locale });
  return { ok: true };
}

export async function submitAttemptAction(attemptId: string): Promise<Result> {
  const viewer = await getViewer();
  if (!viewer || !uuid.safeParse(attemptId).success) return { ok: false, error: "error" };
  const { error } = await (await createClient()).rpc("submit_exam_attempt", { _attempt_id: attemptId });
  if (error) return { ok: false, error: "error" };
  updateTag(`learner:${viewer.id}`);
  return { ok: true };
}
