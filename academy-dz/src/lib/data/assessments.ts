import "server-only";
import type { QuestionInitial, QuestionType } from "@/features/assessments/schemas";
import { createClient } from "@/lib/supabase/server";

/** A question with its choices and key, as the editor needs it (RLS applies). */
export async function loadQuestionForEditor(id: string): Promise<QuestionInitial | null> {
  const supabase = await createClient();
  const [{ data: q }, { data: choices }, { data: key }] = await Promise.all([
    supabase
      .from("questions")
      .select("id, subject_id, level_id, type, prompt, default_points, difficulty, is_shared, tags, author_id")
      .eq("id", id)
      .maybeSingle(),
    supabase.from("question_choices").select("id, label, sort_order").eq("question_id", id).order("sort_order"),
    supabase.from("question_answer_keys").select("*").eq("question_id", id).maybeSingle(),
  ]);
  if (!q) return null;
  const correct = new Set<string>((key?.correct_choice_ids as string[] | null) ?? []);
  return {
    id: q.id,
    subjectId: q.subject_id,
    levelId: q.level_id ?? "",
    type: q.type as QuestionType,
    prompt: q.prompt,
    points: Number(q.default_points),
    difficulty: q.difficulty,
    shared: q.is_shared,
    tags: q.tags ?? [],
    choices: (choices ?? []).map((c) => ({ id: c.id, label: c.label, correct: correct.has(c.id) })),
    correctBoolean: key?.correct_boolean ?? null,
    acceptedAnswers: key?.accepted_answers ?? [],
    caseSensitive: key?.case_sensitive ?? false,
    numericAnswer: key?.numeric_answer == null ? null : Number(key.numeric_answer),
    numericTolerance: Number(key?.numeric_tolerance ?? 0),
    toleranceRelative: key?.tolerance_is_relative ?? false,
    unit: key?.unit ?? "",
    expression: key?.expression_answer ?? "",
    variables: key?.expression_variables ?? ["x"],
    explanation: key?.explanation ?? "",
  };
}

/** Short plain-text version of a prompt for lists (Markdown/LaTeX kept as typed). */
export function promptExcerpt(prompt: string, max = 140): string {
  const flat = prompt.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1)}…` : flat;
}

/** Course, its lessons and the chapters of its level/subject, for the exercise and exam editors. */
export async function loadCourseContext(courseId: string, locale: string) {
  const supabase = await createClient();
  const [{ data: course }, { data: lessons }] = await Promise.all([
    supabase.from("courses").select("id, title, level_id, subject_id").eq("id", courseId).maybeSingle(),
    supabase.from("lessons").select("id, title").eq("course_id", courseId).order("sort_order"),
  ]);
  if (!course) return null;
  const { data: chapters } = await supabase
    .from("chapters")
    .select("id, title_ar, title_fr, title_en")
    .eq("level_id", course.level_id)
    .eq("subject_id", course.subject_id)
    .order("sort_order");
  const { localized } = await import("@/lib/utils");
  return {
    course,
    lessons: (lessons ?? []) as { id: string; title: string }[],
    chapters: (chapters ?? []).map((c) => ({ id: c.id as string, title: localized(c, "title", locale) })),
  };
}
