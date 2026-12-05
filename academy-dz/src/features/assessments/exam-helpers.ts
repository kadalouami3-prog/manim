import "server-only";
import type { createClient } from "@/lib/supabase/server";
import { engineError } from "./schemas";

type Result = { ok: true } | { ok: false; error: string };

/** Adds bank questions at the end of an exam (used by the builder too). */
export async function appendToExam(
  supabase: Awaited<ReturnType<typeof createClient>>,
  examId: string,
  questionIds: string[],
  points?: number,
): Promise<Result> {
  const [{ data: last }, { data: present }, { data: bank }] = await Promise.all([
    supabase.from("exam_questions").select("sort_order").eq("exam_id", examId).order("sort_order", { ascending: false }).limit(1),
    supabase.from("exam_questions").select("question_id").eq("exam_id", examId),
    supabase.from("questions").select("id, default_points").in("id", questionIds),
  ]);
  const already = new Set((present ?? []).map((p) => p.question_id));
  let order = (last?.[0]?.sort_order ?? -1) + 1;
  const rows = questionIds
    .filter((qid) => !already.has(qid))
    .map((qid) => {
      const q = (bank ?? []).find((b) => b.id === qid);
      return q ? { exam_id: examId, question_id: qid, points: points ?? Number(q.default_points), sort_order: order++ } : null;
    })
    .filter((r) => r !== null);
  if (!rows.length) return { ok: true };
  const { error } = await supabase.from("exam_questions").insert(rows);
  if (error) return { ok: false, error: engineError(error.message) };
  return { ok: true };
}
