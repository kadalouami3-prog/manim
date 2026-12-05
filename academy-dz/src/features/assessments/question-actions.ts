"use server";

import { z } from "zod";
import { getStaff, type Viewer } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { appendToExam } from "./exam-helpers";
import { answerKeyRow, engineError, parseTags, questionInput, type QuestionInput } from "./schemas";

/*
 * Question bank. Writes run as the signed-in teacher: Row Level Security
 * (author or exams.manage_all) is the real gate; these checks give clear
 * messages. Answer keys are stored in their own table that students never read.
 */

export type QuestionResult = { ok: true; id: string } | { ok: false; error: string; field?: string };
type Result = { ok: true } | { ok: false; error: string };

async function author(): Promise<Viewer | null> {
  return (await getStaff("courses.create")) ?? (await getStaff("exams.manage_all"));
}

export async function saveQuestionAction(input: QuestionInput, addToExamId?: string): Promise<QuestionResult> {
  const viewer = await author();
  if (!viewer) return { ok: false, error: "error" };
  const parsed = questionInput.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, error: issue?.message && issue.code === "custom" ? issue.message : "invalid", field: String(issue?.path[0] ?? "") };
  }
  const q = parsed.data;
  if (q.imagePath && (!q.imagePath.startsWith(`${viewer.id}/`) || q.imagePath.includes(".."))) return { ok: false, error: "error" };
  const supabase = await createClient();

  const { data: taught } = await supabase.from("level_subjects").select("id").eq("level_id", q.levelId).eq("subject_id", q.subjectId).limit(1);
  if (!taught?.length) return { ok: false, error: "notTaught", field: "subjectId" };

  const row = {
    type: q.type,
    subject_id: q.subjectId,
    level_id: q.levelId,
    chapter_id: q.chapterId || null,
    prompt: q.prompt,
    image_path: q.imagePath,
    default_points: q.points,
    difficulty: q.difficulty,
    is_shared: q.shared,
    tags: parseTags(q.tags),
  };

  let id = q.id;
  let oldImage: string | null = null;
  if (id) {
    const { data: current } = await supabase.from("questions").select("image_path, type").eq("id", id).maybeSingle();
    if (!current) return { ok: false, error: "error" };
    oldImage = current.image_path;
    const { data, error } = await supabase.from("questions").update(row).eq("id", id).select("id");
    if (error || !data?.length) return { ok: false, error: "error" };
  } else {
    const { data, error } = await supabase.from("questions").insert(row).select("id").single();
    if (error || !data) return { ok: false, error: "error" };
    id = data.id as string;
  }

  // Choices: update kept ones, add new ones, remove the rest.
  const usesChoices = q.type === "single_choice" || q.type === "multiple_choice";
  const { data: existing } = await supabase.from("question_choices").select("id").eq("question_id", id);
  const keep = new Set(usesChoices ? q.choices.map((c) => c.id).filter(Boolean) : []);
  const removed = (existing ?? []).map((c) => c.id as string).filter((cid) => !keep.has(cid));
  const correctIds: string[] = [];
  // Clear the key's choice references first so removed choices are not referenced.
  await supabase.from("question_answer_keys").update({ correct_choice_ids: [] }).eq("question_id", id);
  if (removed.length) {
    const { error } = await supabase.from("question_choices").delete().in("id", removed);
    if (error) return { ok: false, error: "error" };
  }
  if (usesChoices) {
    for (const [index, choice] of q.choices.entries()) {
      if (choice.id && (existing ?? []).some((c) => c.id === choice.id)) {
        const { error } = await supabase.from("question_choices").update({ label: choice.label, sort_order: index }).eq("id", choice.id);
        if (error) return { ok: false, error: "error" };
        if (choice.correct) correctIds.push(choice.id);
      } else {
        const { data, error } = await supabase
          .from("question_choices")
          .insert({ question_id: id, label: choice.label, sort_order: index })
          .select("id")
          .single();
        if (error || !data) return { ok: false, error: "error" };
        if (choice.correct) correctIds.push(data.id as string);
      }
    }
  }

  const { error: keyError } = await supabase
    .from("question_answer_keys")
    .upsert({ question_id: id, ...answerKeyRow(q, correctIds) }, { onConflict: "question_id" });
  if (keyError) {
    const code = engineError(keyError.message);
    return { ok: false, error: code === "error" ? "error" : code, field: code === "error" ? undefined : "expression" };
  }

  if (oldImage && oldImage !== q.imagePath) {
    await supabase.storage.from("question-images").remove([oldImage]);
  }

  if (addToExamId && z.uuid().safeParse(addToExamId).success) {
    const added = await appendToExam(supabase, addToExamId, [id], q.points);
    if (!added.ok) return { ok: false, error: added.error };
  }
  return { ok: true, id };
}

export async function deleteQuestionAction(id: string): Promise<Result> {
  if (!(await author()) || !z.uuid().safeParse(id).success) return { ok: false, error: "error" };
  const supabase = await createClient();
  const { data: current } = await supabase.from("questions").select("image_path").eq("id", id).maybeSingle();
  const { data, error } = await supabase.from("questions").delete().eq("id", id).select("id");
  if (error?.code === "23503") return { ok: false, error: "inUse" };
  if (error || !data?.length) return { ok: false, error: "error" };
  if (current?.image_path) await supabase.storage.from("question-images").remove([current.image_path]);
  return { ok: true };
}

/** Live check of an expression answer while the teacher types it. */
export async function checkExpressionAction(expression: string, variables: string[]): Promise<boolean> {
  if (!(await author())) return false;
  const supabase = await createClient();
  const { data } = await supabase.rpc("check_expression", { _expr: expression.slice(0, 500), _vars: variables.slice(0, 5) });
  return data === true;
}
