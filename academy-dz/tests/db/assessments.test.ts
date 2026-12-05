import { describe, expect, it } from "vitest";
import { createCourse, createUser, ids, sql } from "./helpers";

async function setupExam(opts: { reviewMode?: "immediate" | "manual"; durationMinutes?: number | null } = {}) {
  const teacher = await createUser(["teacher"]);
  const courseId = await createCourse(teacher.id);
  const { math, l3as } = await ids();

  const { data: q, error: qe } = await teacher.client
    .from("questions")
    .insert({ subject_id: math, level_id: l3as, type: "single_choice", prompt: "$2+2=$ ?" })
    .select("id")
    .single();
  if (qe) throw qe;
  const { data: choices } = await teacher.client
    .from("question_choices")
    .insert([
      { question_id: q!.id, label: "3", sort_order: 1 },
      { question_id: q!.id, label: "4", sort_order: 2 },
    ])
    .select("id, label");
  const correct = choices!.find((c) => c.label === "4")!.id;
  const keyRes = await teacher.client
    .from("question_answer_keys")
    .insert({ question_id: q!.id, correct_choice_ids: [correct], explanation: "لأن 2+2=4" });
  if (keyRes.error) throw keyRes.error;

  const { data: exam, error: ee } = await teacher.client
    .from("exams")
    .insert({
      course_id: courseId,
      subject_id: math,
      level_id: l3as,
      title: "اختبار قصير",
      status: "published",
      review_mode: opts.reviewMode ?? "immediate",
      duration_minutes: opts.durationMinutes ?? null,
    })
    .select("id")
    .single();
  if (ee) throw ee;
  const { data: eq } = await teacher.client
    .from("exam_questions")
    .insert({ exam_id: exam!.id, question_id: q!.id, points: 4 })
    .select("id")
    .single();
  return { teacher, courseId, questionId: q!.id, correct, examId: exam!.id, examQuestionId: eq!.id };
}

describe("question bank secrecy", () => {
  it("students cannot read questions, choices or answer keys", async () => {
    const { questionId } = await setupExam();
    const s = await createUser(["student"]);
    expect((await s.client.from("questions").select("id").eq("id", questionId)).data).toHaveLength(0);
    expect((await s.client.from("question_choices").select("id").eq("question_id", questionId)).data).toHaveLength(0);
    expect((await s.client.from("question_answer_keys").select("*").eq("question_id", questionId)).data).toHaveLength(0);
  });

  it("other teachers cannot read private questions; shared questions are readable", async () => {
    const { questionId, teacher } = await setupExam();
    const other = await createUser(["teacher"]);
    expect((await other.client.from("questions").select("id").eq("id", questionId)).data).toHaveLength(0);
    await teacher.client.from("questions").update({ is_shared: true }).eq("id", questionId);
    expect((await other.client.from("questions").select("id").eq("id", questionId)).data).toHaveLength(1);
  });

  it("an answer key cannot point at another question's choice", async () => {
    const a = await setupExam();
    const b = await setupExam();
    const { error } = await a.teacher.client
      .from("question_answer_keys")
      .update({ correct_choice_ids: [b.correct] })
      .eq("question_id", a.questionId);
    expect(error).not.toBeNull();
  });

  it("exam total points follow the questions", async () => {
    const { examId } = await setupExam();
    const [row] = await sql<{ total_points: string }>(`select total_points from exams where id = $1`, [examId]);
    expect(Number(row.total_points)).toBe(4);
  });
});

describe("exam attempts", () => {
  it("students can see eligible exams but cannot create or edit attempts directly", async () => {
    const { examId } = await setupExam();
    const s = await createUser(["student"]);
    expect((await s.client.from("exams").select("id").eq("id", examId)).data).toHaveLength(1);
    expect((await s.client.rpc("can_take_exam", { _exam_id: examId })).data).toBe(true);
    const ins = await s.client.from("exam_attempts").insert({ exam_id: examId, student_id: s.id, attempt_number: 1 });
    expect(ins.error).not.toBeNull();
  });

  it("answers can be saved only while the attempt is open, and only by its owner", async () => {
    const { examId, examQuestionId } = await setupExam({ durationMinutes: 30 });
    const s = await createUser(["student"]);
    const other = await createUser(["student"]);
    const [attempt] = await sql<{ id: string }>(
      `insert into exam_attempts (exam_id, student_id, attempt_number, deadline_at)
       values ($1, $2, 1, now() + interval '30 minutes') returning id`,
      [examId, s.id],
    );

    const save = await s.client
      .from("attempt_answers")
      .insert({ attempt_id: attempt.id, exam_id: examId, exam_question_id: examQuestionId, response: { choice_ids: [] } });
    expect(save.error).toBeNull();

    const intrude = await other.client
      .from("attempt_answers")
      .update({ response: { choice_ids: ["x"] } })
      .eq("attempt_id", attempt.id);
    expect(intrude.error).toBeNull(); // filtered by RLS → no rows touched
    const [stored] = await sql<{ response: unknown }>(`select response from attempt_answers where attempt_id = $1`, [attempt.id]);
    expect(stored.response).toEqual({ choice_ids: [] });

    // After the deadline (plus grace) saving is refused.
    await sql(`update exam_attempts set deadline_at = now() - interval '5 minutes' where id = $1`, [attempt.id]);
    const late = await s.client
      .from("attempt_answers")
      .update({ response: { choice_ids: ["late"] } })
      .eq("attempt_id", attempt.id)
      .select();
    expect(late.data ?? []).toHaveLength(0);
  });

  it("students cannot grade themselves", async () => {
    const { examId, examQuestionId } = await setupExam();
    const s = await createUser(["student"]);
    const [attempt] = await sql<{ id: string }>(
      `insert into exam_attempts (exam_id, student_id, attempt_number) values ($1, $2, 1) returning id`,
      [examId, s.id],
    );
    const { data: ans } = await s.client
      .from("attempt_answers")
      .insert({ attempt_id: attempt.id, exam_id: examId, exam_question_id: examQuestionId, response: {} })
      .select("id")
      .single();
    const g = await s.client.from("answer_grades").insert({ attempt_answer_id: ans!.id, is_correct: true, points_awarded: 4 });
    expect(g.error).not.toBeNull();
    const upd = await s.client.from("exam_attempts").update({ score: 20 }).eq("id", attempt.id);
    expect(upd.error).not.toBeNull();
  });

  it("per-question grades stay hidden until the exam's review rule allows it", async () => {
    const { examId, examQuestionId, teacher } = await setupExam({ reviewMode: "manual" });
    const s = await createUser(["student"]);
    const [attempt] = await sql<{ id: string }>(
      `insert into exam_attempts (exam_id, student_id, attempt_number, status, submitted_at)
       values ($1, $2, 1, 'graded', now()) returning id`,
      [examId, s.id],
    );
    const [answer] = await sql<{ id: string }>(
      `insert into attempt_answers (attempt_id, exam_id, exam_question_id, response) values ($1, $2, $3, '{}') returning id`,
      [attempt.id, examId, examQuestionId],
    );
    await sql(`insert into answer_grades (attempt_answer_id, is_correct, points_awarded) values ($1, true, 4)`, [answer.id]);

    expect((await s.client.from("answer_grades").select("*").eq("attempt_answer_id", answer.id)).data).toHaveLength(0);
    expect((await teacher.client.from("answer_grades").select("*").eq("attempt_answer_id", answer.id)).data).toHaveLength(1);

    await teacher.client.from("exams").update({ results_published_at: new Date().toISOString() }).eq("id", examId);
    expect((await s.client.from("answer_grades").select("*").eq("attempt_answer_id", answer.id)).data).toHaveLength(1);
  });

  it("teachers cannot tamper with an exam's total points", async () => {
    const { examId, teacher } = await setupExam();
    const { error } = await teacher.client.from("exams").update({ total_points: 1000 }).eq("id", examId);
    expect(error?.code).toBe("42501");
  });
});

describe("exercises", () => {
  it("'after_attempt' solutions unlock once the student records an attempt", async () => {
    const teacher = await createUser(["teacher"]);
    const courseId = await createCourse(teacher.id);
    const { math, l3as } = await ids();
    const { data: ex } = await teacher.client
      .from("exercises")
      .insert({ course_id: courseId, subject_id: math, level_id: l3as, title: "تمرين", statement: "احسب $\\lim_{x\\to 0} \\frac{\\sin x}{x}$", status: "published" })
      .select("id")
      .single();
    await teacher.client.from("exercise_solutions").insert({ exercise_id: ex!.id, solution: "النهاية تساوي 1" });

    const s = await createUser(["student"]);
    expect((await s.client.from("exercises").select("id").eq("id", ex!.id)).data).toHaveLength(1);
    expect((await s.client.from("exercise_solutions").select("solution").eq("exercise_id", ex!.id)).data).toHaveLength(0);
    expect((await s.client.from("exercise_progress").insert({ exercise_id: ex!.id, status: "attempted" })).error).toBeNull();
    expect((await s.client.from("exercise_solutions").select("solution").eq("exercise_id", ex!.id)).data).toHaveLength(1);
  });

  it("teachers cannot publish a stand-alone exercise without review", async () => {
    const teacher = await createUser(["teacher"]);
    const { math, l3as } = await ids();
    const { error } = await teacher.client
      .from("exercises")
      .insert({ subject_id: math, level_id: l3as, title: "تمرين حر", statement: "x", status: "published" });
    expect(error?.code).toBe("42501");
    const manager = await createUser(["content_manager"]);
    const ok = await manager.client
      .from("exercises")
      .insert({ subject_id: math, level_id: l3as, title: "تمرين حر", statement: "x", status: "published" });
    expect(ok.error).toBeNull();
  });
});
