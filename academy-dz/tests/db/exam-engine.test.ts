import { describe, expect, it } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createCourse, createUser, ids, sql, type TestUser } from "./helpers";

type QType = "single_choice" | "multiple_choice" | "true_false" | "short_answer" | "numeric" | "math_expression" | "essay";

async function addQuestion(
  client: SupabaseClient,
  type: QType,
  key: Record<string, unknown>,
  choices: string[] = [],
  correctLabels: string[] = [],
) {
  const { math, l3as } = await ids();
  const { data: q, error } = await client
    .from("questions")
    .insert({ subject_id: math, level_id: l3as, type, prompt: `Q ${type}` })
    .select("id")
    .single();
  if (error) throw error;
  let choiceRows: { id: string; label: string }[] = [];
  if (choices.length) {
    const res = await client
      .from("question_choices")
      .insert(choices.map((label, i) => ({ question_id: q!.id, label, sort_order: i })))
      .select("id, label");
    if (res.error) throw res.error;
    choiceRows = res.data!;
  }
  const correct = choiceRows.filter((c) => correctLabels.includes(c.label)).map((c) => c.id);
  const k = await client
    .from("question_answer_keys")
    .insert({ question_id: q!.id, correct_choice_ids: correct, ...key });
  if (k.error) throw k.error;
  return { id: q!.id as string, choices: choiceRows };
}

interface ExamSetup {
  teacher: TestUser;
  examId: string;
  questions: Record<string, { id: string; choices: { id: string; label: string }[] }>;
}

async function setupFullExam(
  exam: Record<string, unknown> = {},
  only?: QType[],
): Promise<ExamSetup> {
  const teacher = await createUser(["teacher"]);
  const courseId = await createCourse(teacher.id);
  const { math, l3as } = await ids();
  const all: Record<string, () => Promise<{ id: string; choices: { id: string; label: string }[] }>> = {
    single_choice: () => addQuestion(teacher.client, "single_choice", {}, ["3", "4"], ["4"]),
    multiple_choice: () => addQuestion(teacher.client, "multiple_choice", {}, ["2", "3", "4"], ["2", "3"]),
    true_false: () => addQuestion(teacher.client, "true_false", { correct_boolean: false }),
    short_answer: () => addQuestion(teacher.client, "short_answer", { accepted_answers: ["الدالة الأسية"] }),
    numeric: () => addQuestion(teacher.client, "numeric", { numeric_answer: 9.81, numeric_tolerance: 0.05 }),
    math_expression: () => addQuestion(teacher.client, "math_expression", { expression_answer: "2x e^(x^2)" }),
    essay: () => addQuestion(teacher.client, "essay", {}),
  };
  const types = only ?? (Object.keys(all) as QType[]);
  const { data: e, error } = await teacher.client
    .from("exams")
    .insert({ course_id: courseId, subject_id: math, level_id: l3as, title: "امتحان", status: "published", ...exam })
    .select("id")
    .single();
  if (error) throw error;
  const questions: ExamSetup["questions"] = {};
  let i = 0;
  for (const t of types) {
    questions[t] = await all[t]();
    const r = await teacher.client
      .from("exam_questions")
      .insert({ exam_id: e!.id, question_id: questions[t].id, points: 2, sort_order: i++ });
    if (r.error) throw r.error;
  }
  return { teacher, examId: e!.id, questions };
}

async function paper(s: TestUser, attemptId: string) {
  const { data, error } = await s.client.rpc("get_attempt_paper", { _attempt_id: attemptId });
  if (error) throw error;
  return data as {
    attempt: { status: string };
    questions: { exam_question_id: string; type: QType; choices: { id: string; label: string }[] | null }[];
  };
}

describe("exam engine: full attempt", () => {
  it("grades every automatic type on the server and waits for the essay", async () => {
    const { examId, teacher } = await setupFullExam({ passing_score: 50 });
    const s = await createUser(["student"]);
    const { data: attemptId, error } = await s.client.rpc("start_exam_attempt", { _exam_id: examId });
    expect(error).toBeNull();

    // Starting again returns the same open attempt.
    expect((await s.client.rpc("start_exam_attempt", { _exam_id: examId })).data).toBe(attemptId);

    const p = await paper(s, attemptId);
    expect(p.questions).toHaveLength(7);
    // The paper never contains answer keys.
    expect(JSON.stringify(p)).not.toMatch(/correct|accepted|9\.81|explanation|e\^\(x\^2\)/);

    const byType = Object.fromEntries(p.questions.map((q) => [q.type, q]));
    const label = (t: QType, l: string) => byType[t].choices!.find((c) => c.label === l)!.id;
    const answers: [QType, Record<string, unknown>][] = [
      ["single_choice", { choice_ids: [label("single_choice", "4")] }],
      ["multiple_choice", { choice_ids: [label("multiple_choice", "2")] }], // incomplete → wrong
      ["true_false", { value: false }],
      ["short_answer", { text: "  الدالة الاسية " }], // hamza and spaces folded
      ["numeric", { value: "9,8" }], // decimal comma, inside tolerance
      ["math_expression", { text: "2*x*exp(x^2)" }],
      ["essay", { text: "برهان طويل" }],
    ];
    for (const [t, response] of answers) {
      const r = await s.client.rpc("save_attempt_answer", {
        _attempt_id: attemptId,
        _exam_question_id: byType[t].exam_question_id,
        _response: { ...response, injected: "ignored" },
      });
      expect(r.error).toBeNull();
    }
    const [stored] = await sql<{ response: Record<string, unknown> }>(
      `select response from attempt_answers where attempt_id = $1 limit 1`,
      [attemptId],
    );
    expect(stored.response).not.toHaveProperty("injected");

    expect((await s.client.rpc("submit_exam_attempt", { _attempt_id: attemptId })).error).toBeNull();

    const [a] = await sql<{ status: string; score: string; max_score: string; needs_manual_grading: boolean }>(
      `select status, score, max_score, needs_manual_grading from exam_attempts where id = $1`,
      [attemptId],
    );
    expect(a.status).toBe("submitted");
    expect(Number(a.score)).toBe(10); // 5 right × 2 points
    expect(Number(a.max_score)).toBe(14);
    expect(a.needs_manual_grading).toBe(true);

    // Saving after submission is refused.
    const late = await s.client.rpc("save_attempt_answer", {
      _attempt_id: attemptId,
      _exam_question_id: byType.single_choice.exam_question_id,
      _response: { choice_ids: [] },
    });
    expect(late.error?.message).toBe("attempt_closed");

    // Student review (immediate mode): corrections visible, the essay pending.
    const review = (await s.client.rpc("get_attempt_review", { _attempt_id: attemptId })).data;
    expect(review.released).toBe(true);
    const essay = review.questions.find((q: { type: string }) => q.type === "essay");
    expect(essay.needs_grading).toBe(true);
    expect(essay.answer_id).toBeNull(); // students never get grading handles

    // Teacher grades the essay → attempt graded, passing points awarded.
    const tReview = (await teacher.client.rpc("get_attempt_review", { _attempt_id: attemptId })).data;
    const essayAnswer = tReview.questions.find((q: { type: string }) => q.type === "essay").answer_id;
    expect((await teacher.client.rpc("grade_attempt_answer", { _attempt_answer_id: essayAnswer, _points: 3 })).error?.message).toBe("invalid_points");
    const g = await teacher.client.rpc("grade_attempt_answer", {
      _attempt_answer_id: essayAnswer,
      _points: 1.5,
      _feedback: "جيد",
    });
    expect(g.error).toBeNull();
    const [after] = await sql<{ status: string; score: string }>(`select status, score from exam_attempts where id = $1`, [attemptId]);
    expect(after.status).toBe("graded");
    expect(Number(after.score)).toBe(11.5);
    const ledger = await sql(`select reason from points_ledger where user_id = $1 and source_id = $2 order by reason`, [s.id, examId]);
    expect(ledger.map((r) => r.reason)).toEqual(["exam_passed", "exam_submitted"]);
  });

  it("another student cannot read, answer or submit someone else's attempt", async () => {
    const { examId } = await setupFullExam({}, ["single_choice"]);
    const s = await createUser(["student"]);
    const other = await createUser(["student"]);
    const { data: attemptId } = await s.client.rpc("start_exam_attempt", { _exam_id: examId });
    const p = await paper(s, attemptId);
    expect((await other.client.rpc("get_attempt_paper", { _attempt_id: attemptId })).error).not.toBeNull();
    expect(
      (await other.client.rpc("save_attempt_answer", {
        _attempt_id: attemptId,
        _exam_question_id: p.questions[0].exam_question_id,
        _response: { choice_ids: [] },
      })).error,
    ).not.toBeNull();
    expect((await other.client.rpc("submit_exam_attempt", { _attempt_id: attemptId })).error).not.toBeNull();
    expect((await other.client.rpc("get_attempt_review", { _attempt_id: attemptId })).error).not.toBeNull();
    const other2 = await createUser(["teacher"]);
    expect((await other2.client.rpc("get_exam_results", { _exam_id: examId })).error).not.toBeNull();
  });
});

describe("exam engine: rules", () => {
  it("enforces the attempt limit and the opening window", async () => {
    const { examId, teacher } = await setupFullExam({ max_attempts: 1 }, ["true_false"]);
    const s = await createUser(["student"]);
    const { data: id1 } = await s.client.rpc("start_exam_attempt", { _exam_id: examId });
    await s.client.rpc("submit_exam_attempt", { _attempt_id: id1 });
    expect((await s.client.rpc("start_exam_attempt", { _exam_id: examId })).error?.message).toBe("no_attempts_left");

    await teacher.client
      .from("exams")
      .update({ max_attempts: null, opens_at: new Date(Date.now() + 3600_000).toISOString() })
      .eq("id", examId);
    expect((await s.client.rpc("start_exam_attempt", { _exam_id: examId })).error?.message).toBe("exam_not_open");
  });

  it("closes an attempt automatically once its time is over", async () => {
    const { examId, questions } = await setupFullExam({ duration_minutes: 10 }, ["single_choice"]);
    const s = await createUser(["student"]);
    const { data: attemptId } = await s.client.rpc("start_exam_attempt", { _exam_id: examId });
    const p = await paper(s, attemptId);
    const right = questions.single_choice.choices.find((c) => c.label === "4")!.id;
    await s.client.rpc("save_attempt_answer", {
      _attempt_id: attemptId,
      _exam_question_id: p.questions[0].exam_question_id,
      _response: { choice_ids: [right] },
    });
    await sql(`update exam_attempts set deadline_at = now() - interval '2 minutes' where id = $1`, [attemptId]);
    const again = await paper(s, attemptId);
    expect(again.attempt.status).toBe("graded");
    const [a] = await sql<{ score: string }>(`select score from exam_attempts where id = $1`, [attemptId]);
    expect(Number(a.score)).toBe(2); // the saved answer still counts
  });

  it("shuffles question order per attempt when asked, and keeps every question", async () => {
    const { examId } = await setupFullExam({ shuffle_questions: true, shuffle_choices: true });
    const orders = new Set<string>();
    for (let i = 0; i < 4; i++) {
      const s = await createUser(["student"]);
      const { data: attemptId } = await s.client.rpc("start_exam_attempt", { _exam_id: examId });
      const p = await paper(s, attemptId);
      expect(new Set(p.questions.map((q) => q.exam_question_id)).size).toBe(7);
      orders.add(p.questions.map((q) => q.type).join(","));
    }
    expect(orders.size).toBeGreaterThan(1);
  });

  it("freezes the question list once students have attempts", async () => {
    const { examId, teacher, questions } = await setupFullExam({}, ["true_false"]);
    const extra = await addQuestion(teacher.client, "true_false", { correct_boolean: true });
    const s = await createUser(["student"]);
    await s.client.rpc("start_exam_attempt", { _exam_id: examId });
    const add = await teacher.client.from("exam_questions").insert({ exam_id: examId, question_id: extra.id, points: 1 });
    expect(add.error?.message).toBe("exam_locked");
    const del = await teacher.client.from("exam_questions").delete().eq("question_id", questions.true_false.id);
    expect(del.error?.message).toBe("exam_locked");
    // The exam can still be deleted as a whole.
    expect((await teacher.client.from("exams").delete().eq("id", examId)).error).toBeNull();
  });

  it("manual review mode hides the score and corrections until results are published", async () => {
    const { examId, teacher } = await setupFullExam({ review_mode: "manual" }, ["true_false"]);
    const s = await createUser(["student"]);
    const { data: attemptId } = await s.client.rpc("start_exam_attempt", { _exam_id: examId });
    await s.client.rpc("submit_exam_attempt", { _attempt_id: attemptId });
    let review = (await s.client.rpc("get_attempt_review", { _attempt_id: attemptId })).data;
    expect(review.released).toBe(false);
    expect(review.attempt.score).toBeNull();
    expect(review.questions[0].correction).toBeNull();

    const { data: notified } = await teacher.client.rpc("publish_exam_results", { _exam_id: examId });
    expect(notified).toBe(1);
    review = (await s.client.rpc("get_attempt_review", { _attempt_id: attemptId })).data;
    expect(review.released).toBe(true);
    expect(review.questions[0].correction.correct_boolean).toBe(false);
    const [n] = await sql<{ link: string }>(`select link from notifications where user_id = $1 and kind = 'exam_results'`, [s.id]);
    expect(n.link).toBe(`/dashboard/student/attempts/${attemptId}`);
  });

  it("rejects answer keys with an invalid expression", async () => {
    const teacher = await createUser(["teacher"]);
    await expect(addQuestion(teacher.client, "math_expression", { expression_answer: "2x+" })).rejects.toBeTruthy();
    expect((await teacher.client.rpc("check_math_expression", { _expr: "sqrt(x)/(1+x^2)" })).data).toBe(true);
    expect((await teacher.client.rpc("check_math_expression", { _expr: "x)(" })).data).toBe(false);
  });
});

describe("math expression equivalence", () => {
  const cases: [string, string, boolean][] = [
    ["(x+1)^2", "x^2+2x+1", true],
    ["2 sin(x)cos(x)", "sin(2x)", true],
    ["ln(x^2)", "2ln(x)", true], // equal wherever the key is defined (x > 0)… and at negative x the key is undefined
    ["1/(x-1)", "1/(x-1)", true],
    ["x^2", "x^3", false],
    ["٣x", "3x", true],
    ["-x^2", "(-x)^2", false],
    ["e^(ln(x))", "x", false], // differs at negative sample points where the student's form is undefined
  ];
  it.each(cases)("%s vs %s", async (student, key, expected) => {
    const [row] = await sql<{ ok: boolean }>(`select private.math_equivalent($1, $2, array['x']) as ok`, [student, key]);
    expect(row.ok).toBe(expected);
  });
});

describe("question editor", () => {
  it("saves a question atomically, keeps choice ids and is refused to students", async () => {
    const teacher = await createUser(["teacher"]);
    const { math, l3as } = await ids();
    const data = {
      subject_id: math,
      level_id: l3as,
      type: "single_choice",
      prompt: "$\\sqrt{16}$ = ?",
      choices: [
        { label: "2", correct: false },
        { label: "4", correct: true },
      ],
      key: { explanation: "لأن 4×4=16" },
    };
    const { data: qid, error } = await teacher.client.rpc("save_question", { _id: null, _data: data });
    expect(error).toBeNull();
    const { data: choices } = await teacher.client.from("question_choices").select("id, label").eq("question_id", qid).order("sort_order");
    const four = choices!.find((c) => c.label === "4")!;

    // Edit: rename "2" to "8", keep "4" (same id), add "16".
    const edit = {
      ...data,
      choices: [
        { id: choices![0].id, label: "8", correct: false },
        { id: four.id, label: "4", correct: true },
        { label: "16", correct: false },
      ],
    };
    expect((await teacher.client.rpc("save_question", { _id: qid, _data: edit })).error).toBeNull();
    const { data: after } = await teacher.client.from("question_choices").select("id, label").eq("question_id", qid).order("sort_order");
    expect(after!.map((c) => c.label)).toEqual(["8", "4", "16"]);
    expect(after![1].id).toBe(four.id);
    const { data: key } = await teacher.client.from("question_answer_keys").select("correct_choice_ids").eq("question_id", qid).single();
    expect(key!.correct_choice_ids).toEqual([four.id]);

    const s = await createUser(["student"]);
    expect((await s.client.rpc("save_question", { _id: null, _data: data })).error).not.toBeNull();
    expect((await s.client.rpc("save_question", { _id: qid, _data: data })).error?.code).toBe("42501");
  });
});
