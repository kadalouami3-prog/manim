import { describe, expect, it } from "vitest";
import { createCourse, createUser, ids, sql, type TestUser } from "./helpers";

type QType = "single_choice" | "multiple_choice" | "true_false" | "short_answer" | "numeric" | "math_expression" | "essay";

interface QuestionSpec {
  type: QType;
  prompt?: string;
  choices?: { label: string; correct?: boolean }[];
  key?: Record<string, unknown>;
}

/** Creates a bank question with its choices and answer key, as the teacher. */
async function makeQuestion(teacher: TestUser, spec: QuestionSpec) {
  const { math, l3as } = await ids();
  const { data: q, error } = await teacher.client
    .from("questions")
    .insert({ subject_id: math, level_id: l3as, type: spec.type, prompt: spec.prompt ?? `سؤال ${spec.type}` })
    .select("id")
    .single();
  if (error) throw error;
  let correct: string[] = [];
  const choiceIds: Record<string, string> = {};
  if (spec.choices) {
    const { data: rows, error: ce } = await teacher.client
      .from("question_choices")
      .insert(spec.choices.map((c, i) => ({ question_id: q!.id, label: c.label, sort_order: i })))
      .select("id, label");
    if (ce) throw ce;
    for (const r of rows!) choiceIds[r.label] = r.id;
    correct = spec.choices.filter((c) => c.correct).map((c) => choiceIds[c.label]);
  }
  if (spec.type !== "essay" || spec.key) {
    const { error: ke } = await teacher.client
      .from("question_answer_keys")
      .insert({ question_id: q!.id, correct_choice_ids: correct, ...(spec.key ?? {}) });
    if (ke) throw ke;
  }
  return { id: q!.id as string, choiceIds };
}

interface ExamOptions {
  reviewMode?: "immediate" | "after_close" | "manual";
  durationMinutes?: number | null;
  maxAttempts?: number | null;
  courseId?: string | null;
  access?: "free" | "premium";
  publish?: boolean;
}

/** Creates an exam (published unless asked otherwise) with the given questions. */
async function makeExam(teacher: TestUser, questions: { id: string; points: number }[], opts: ExamOptions = {}) {
  const { math, l3as } = await ids();
  const { data: exam, error } = await teacher.client
    .from("exams")
    .insert({
      course_id: opts.courseId === undefined ? await createCourse(teacher.id) : opts.courseId,
      subject_id: math,
      level_id: l3as,
      title: "اختبار",
      review_mode: opts.reviewMode ?? "immediate",
      duration_minutes: opts.durationMinutes ?? null,
      max_attempts: opts.maxAttempts ?? null,
      access_type: opts.access ?? "free",
    })
    .select("id")
    .single();
  if (error) throw error;
  const eqIds: string[] = [];
  for (const [i, q] of questions.entries()) {
    const { data, error: qe } = await teacher.client
      .from("exam_questions")
      .insert({ exam_id: exam!.id, question_id: q.id, points: q.points, sort_order: i })
      .select("id")
      .single();
    if (qe) throw qe;
    eqIds.push(data!.id);
  }
  if (opts.publish !== false) {
    const { error: pe } = await teacher.client.from("exams").update({ status: "published" }).eq("id", exam!.id);
    if (pe) throw pe;
  }
  return { examId: exam!.id as string, eqIds };
}

/** The original small fixture: one single-choice question worth 4 points. */
async function setupExam(opts: ExamOptions = {}) {
  const teacher = await createUser(["teacher"]);
  const q = await makeQuestion(teacher, {
    type: "single_choice",
    prompt: "$2+2=$ ?",
    choices: [{ label: "3" }, { label: "4", correct: true }],
    key: { explanation: "لأن 2+2=4" },
  });
  const { examId, eqIds } = await makeExam(teacher, [{ id: q.id, points: 4 }], opts);
  return { teacher, questionId: q.id, correct: q.choiceIds["4"], wrong: q.choiceIds["3"], examId, examQuestionId: eqIds[0] };
}

async function start(s: TestUser, examId: string) {
  const { data, error } = await s.client.rpc("start_exam_attempt", { _exam_id: examId });
  if (error) throw error;
  return data as string;
}

async function save(s: TestUser, attemptId: string, eqId: string, response: Record<string, unknown>) {
  return s.client.rpc("save_attempt_answer", { _attempt_id: attemptId, _exam_question_id: eqId, _response: response });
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

  it("invalid expressions and variables are refused in answer keys", async () => {
    const teacher = await createUser(["teacher"]);
    const q = await makeQuestion(teacher, { type: "math_expression", key: { expression_answer: "2x+1" } });
    const bad = await teacher.client.from("question_answer_keys").update({ expression_answer: "2x+(" }).eq("question_id", q.id);
    expect(bad.error?.message).toContain("invalid_expression");
    const vars = await teacher.client.from("question_answer_keys").update({ expression_variables: ["e"] }).eq("question_id", q.id);
    expect(vars.error?.message).toContain("invalid_variables");
    expect((await teacher.client.rpc("check_expression", { _expr: "sqrt(x)+ln(x)" })).data).toBe(true);
    expect((await teacher.client.rpc("check_expression", { _expr: "x+*2" })).data).toBe(false);
  });

  it("exam total points follow the questions", async () => {
    const { examId } = await setupExam();
    const [row] = await sql<{ total_points: string }>(`select total_points from exams where id = $1`, [examId]);
    expect(Number(row.total_points)).toBe(4);
  });

  it("an exam cannot be published empty or with a question that has no answer key", async () => {
    const teacher = await createUser(["teacher"]);
    const empty = await makeExam(teacher, [], { publish: false });
    const e1 = await teacher.client.from("exams").update({ status: "published" }).eq("id", empty.examId);
    expect(e1.error?.message).toContain("exam_empty");

    const { math, l3as } = await ids();
    const { data: q } = await teacher.client
      .from("questions")
      .insert({ subject_id: math, level_id: l3as, type: "numeric", prompt: "g = ?" })
      .select("id")
      .single();
    const keyless = await makeExam(teacher, [{ id: q!.id, points: 2 }], { publish: false });
    const e2 = await teacher.client.from("exams").update({ status: "published" }).eq("id", keyless.examId);
    expect(e2.error?.message).toContain("exam_key_missing");

    await teacher.client.from("question_answer_keys").insert({ question_id: q!.id, numeric_answer: 9.8 });
    const ok = await teacher.client.from("exams").update({ status: "published" }).eq("id", keyless.examId);
    expect(ok.error).toBeNull();

    const direct = await teacher.client
      .from("exams")
      .insert({ subject_id: math, level_id: l3as, title: "مباشر", status: "published" });
    expect(direct.error?.message).toContain("exam_empty");
  });
});

describe("exam attempts", () => {
  it("students can see eligible exams but cannot create or edit attempts directly", async () => {
    const { examId, examQuestionId } = await setupExam();
    const s = await createUser(["student"]);
    expect((await s.client.from("exams").select("id").eq("id", examId)).data).toHaveLength(1);
    expect((await s.client.rpc("can_take_exam", { _exam_id: examId })).data).toBe(true);
    const ins = await s.client.from("exam_attempts").insert({ exam_id: examId, student_id: s.id, attempt_number: 1 });
    expect(ins.error).not.toBeNull();

    const attemptId = await start(s, examId);
    const direct = await s.client
      .from("attempt_answers")
      .insert({ attempt_id: attemptId, exam_id: examId, exam_question_id: examQuestionId, response: {} });
    expect(direct.error?.code).toBe("42501");
  });

  it("the question paper never contains answer keys, and choices can be shuffled per student", async () => {
    const teacher = await createUser(["teacher"]);
    const labels = ["أ", "ب", "ج", "د", "هـ", "و"];
    const q = await makeQuestion(teacher, {
      type: "single_choice",
      choices: labels.map((label, i) => ({ label, correct: i === 2 })),
      key: { explanation: "SECRET-EXPLANATION" },
    });
    const { examId } = await makeExam(teacher, [{ id: q.id, points: 1 }]);
    await sql(`update exams set shuffle_choices = true where id = $1`, [examId]);

    const orders = new Set<string>();
    for (let i = 0; i < 4; i++) {
      const s = await createUser(["student"]);
      const attemptId = await start(s, examId);
      const { data: paper, error } = await s.client.rpc("get_attempt_paper", { _attempt_id: attemptId });
      expect(error).toBeNull();
      const text = JSON.stringify(paper);
      expect(text).not.toContain("SECRET-EXPLANATION");
      expect(text).not.toContain("correct");
      const choices = (paper as { questions: { choices: { label: string }[] }[] }).questions[0].choices;
      expect(choices.map((c) => c.label).sort()).toEqual([...labels].sort());
      orders.add(choices.map((c) => c.label).join(""));
      // Another student cannot open this paper.
      const other = await createUser(["student"]);
      expect((await other.client.rpc("get_attempt_paper", { _attempt_id: attemptId })).error?.code).toBe("42501");
    }
    expect(orders.size).toBeGreaterThan(1);
  });

  it("grades every question type on the server", async () => {
    const teacher = await createUser(["teacher"]);
    const single = await makeQuestion(teacher, { type: "single_choice", choices: [{ label: "1" }, { label: "2", correct: true }] });
    const multi = await makeQuestion(teacher, {
      type: "multiple_choice",
      choices: [{ label: "زوجي", correct: true }, { label: "فردي" }, { label: "أولي", correct: true }],
    });
    const tf = await makeQuestion(teacher, { type: "true_false", key: { correct_boolean: false } });
    const short = await makeQuestion(teacher, { type: "short_answer", key: { accepted_answers: ["الدالة الأسية", "exp"] } });
    const numeric = await makeQuestion(teacher, { type: "numeric", key: { numeric_answer: 9.81, numeric_tolerance: 0.01, tolerance_is_relative: true, unit: "m/s²" } });
    const expr = await makeQuestion(teacher, { type: "math_expression", key: { expression_answer: "2x*e^(x^2)" } });
    const essay = await makeQuestion(teacher, { type: "essay" });
    const wrongExpr = await makeQuestion(teacher, { type: "math_expression", key: { expression_answer: "x^2+2x+1" } });
    const { examId, eqIds } = await makeExam(teacher, [
      { id: single.id, points: 2 },
      { id: multi.id, points: 3 },
      { id: tf.id, points: 1 },
      { id: short.id, points: 2 },
      { id: numeric.id, points: 4 },
      { id: expr.id, points: 4 },
      { id: essay.id, points: 4 },
      { id: wrongExpr.id, points: 2 },
    ]);
    const s = await createUser(["student"]);
    const attemptId = await start(s, examId);
    const answers: Record<string, unknown>[] = [
      { choice_ids: [single.choiceIds["2"]] },
      { choice_ids: [multi.choiceIds["أولي"], multi.choiceIds["زوجي"]] },
      { value: false },
      { text: "  الدالّة الاسية " },
      { value: "9,79" },
      { expression: "2x·exp(x^2)" },
      { text: "نستعمل مبرهنة القيم المتوسطة…" },
      { expression: "x^2+1" },
    ];
    for (const [i, response] of answers.entries()) {
      const { error } = await save(s, attemptId, eqIds[i], response);
      expect(error).toBeNull();
    }
    // Saving twice overwrites.
    await save(s, attemptId, eqIds[2], { value: true });
    await save(s, attemptId, eqIds[2], { value: false });

    expect((await s.client.rpc("submit_exam_attempt", { _attempt_id: attemptId })).error).toBeNull();
    const [attempt] = await sql<{ status: string; score: string; max_score: string; needs_manual_grading: boolean }>(
      `select status, score, max_score, needs_manual_grading from exam_attempts where id = $1`,
      [attemptId],
    );
    expect(attempt.status).toBe("submitted");
    expect(attempt.needs_manual_grading).toBe(true);
    expect(Number(attempt.score)).toBe(2 + 3 + 1 + 2 + 4 + 4);
    expect(Number(attempt.max_score)).toBe(22);

    // The teacher is told and grades the written answer.
    const notes = await sql(`select 1 from notifications where user_id = $1 and kind = 'grading_needed'`, [teacher.id]);
    expect(notes).toHaveLength(1);
    const { data: review } = await teacher.client.rpc("get_attempt_review", { _attempt_id: attemptId });
    const essayItem = (review as { questions: { type: string; answer_id: string; grade: unknown }[] }).questions.find((q) => q.type === "essay")!;
    expect(essayItem.grade).toBeNull();
    expect((await teacher.client.rpc("grade_attempt_answer", { _attempt_answer_id: essayItem.answer_id, _points: 5 })).error?.message).toContain("invalid_points");
    expect((await s.client.rpc("grade_attempt_answer", { _attempt_answer_id: essayItem.answer_id, _points: 4 })).error?.code).toBe("42501");
    const g = await teacher.client.rpc("grade_attempt_answer", { _attempt_answer_id: essayItem.answer_id, _points: 3, _feedback: "حل جيد" });
    expect(g.error).toBeNull();

    const [final] = await sql<{ status: string; score: string }>(`select status, score from exam_attempts where id = $1`, [attemptId]);
    expect(final.status).toBe("graded");
    expect(Number(final.score)).toBe(19);
    const points = await sql<{ reason: string }>(`select reason from points_ledger where user_id = $1 and source_id = $2 order by reason`, [s.id, examId]);
    expect(points.map((p) => p.reason)).toEqual(["exam_passed", "exam_submitted"]);
    const graded = await sql(`select 1 from notifications where user_id = $1 and kind = 'exam_graded'`, [s.id]);
    expect(graded).toHaveLength(1);

    // The student sees corrections (immediate review) including keys and explanations.
    const { data: mine } = await s.client.rpc("get_attempt_review", { _attempt_id: attemptId });
    const m = mine as { released: boolean; attempt: { score: number }; questions: { key: { expression: string | null }; grade: { feedback: string | null } | null }[] };
    expect(m.released).toBe(true);
    expect(Number(m.attempt.score)).toBe(19);
    expect(m.questions[5].key.expression).toBe("2x*e^(x^2)");
    expect(m.questions[6].grade?.feedback).toBe("حل جيد");
  });

  it("enforces attempts, opening hours, eligibility and the deadline", async () => {
    const { examId, examQuestionId, correct } = await setupExam({ maxAttempts: 1, durationMinutes: 30 });
    const s = await createUser(["student"]);
    const a1 = await start(s, examId);
    expect(await start(s, examId)).toBe(a1); // resuming returns the open attempt
    expect((await save(s, a1, examQuestionId, { choice_ids: [correct] })).error).toBeNull();

    // Unknown question and other students are refused.
    expect((await save(s, a1, "00000000-0000-4000-8000-000000000000", {})).error).not.toBeNull();
    const other = await createUser(["student"]);
    expect((await save(other, a1, examQuestionId, { choice_ids: [] })).error?.message).toContain("attempt_closed");
    expect((await other.client.rpc("submit_exam_attempt", { _attempt_id: a1 })).error?.code).toBe("42501");

    // After the deadline (plus grace) nothing can be saved.
    await sql(`update exam_attempts set deadline_at = now() - interval '5 minutes' where id = $1`, [a1]);
    expect((await save(s, a1, examQuestionId, { choice_ids: [] })).error?.message).toContain("attempt_closed");

    // Starting again closes the expired attempt and returns it (one attempt only)…
    expect(await start(s, examId)).toBe(a1);
    // …and afterwards refuses.
    const again = await s.client.rpc("start_exam_attempt", { _exam_id: examId });
    expect(again.error?.message).toContain("no_attempts_left");
    const [closed] = await sql<{ status: string; score: string }>(`select status, score from exam_attempts where id = $1`, [a1]);
    expect(closed.status).toBe("graded");
    expect(Number(closed.score)).toBe(4); // the answer saved in time counts

    // Opening hours.
    const later = await setupExam();
    await sql(`update exams set opens_at = now() + interval '1 day' where id = $1`, [later.examId]);
    expect((await s.client.rpc("start_exam_attempt", { _exam_id: later.examId })).error?.message).toContain("exam_not_open");
    await sql(`update exams set opens_at = now() - interval '2 days', closes_at = now() - interval '1 day' where id = $1`, [later.examId]);
    expect((await s.client.rpc("start_exam_attempt", { _exam_id: later.examId })).error?.message).toContain("exam_closed");

    // Premium exam outside a course: subscribers only.
    const premium = await setupExam({ courseId: null, access: "premium" });
    expect((await s.client.rpc("start_exam_attempt", { _exam_id: premium.examId })).error?.code).toBe("42501");
  });

  it("teachers close attempts abandoned after the deadline", async () => {
    const { examId, teacher } = await setupExam({ durationMinutes: 10 });
    const s = await createUser(["student"]);
    const attemptId = await start(s, examId);
    await sql(`update exam_attempts set deadline_at = now() - interval '1 hour' where id = $1`, [attemptId]);
    const other = await createUser(["teacher"]);
    expect((await other.client.rpc("close_expired_attempts", { _exam_id: examId })).error?.code).toBe("42501");
    const { data: n } = await teacher.client.rpc("close_expired_attempts", { _exam_id: examId });
    expect(n).toBe(1);
    const { data: rows } = await teacher.client.rpc("get_exam_attempts", { _exam_id: examId });
    expect(rows).toHaveLength(1);
    expect(rows![0].status).toBe("graded");
    expect(Number(rows![0].score)).toBe(0);
  });

  it("scores and corrections stay private until the teacher publishes results", async () => {
    const { examId, examQuestionId, correct, teacher } = await setupExam({ reviewMode: "manual" });
    const s = await createUser(["student"]);
    const attemptId = await start(s, examId);
    await save(s, attemptId, examQuestionId, { choice_ids: [correct] });
    await s.client.rpc("submit_exam_attempt", { _attempt_id: attemptId });

    // The score column cannot be read directly; the API hides it before release.
    const direct = await s.client.from("exam_attempts").select("score").eq("id", attemptId);
    expect(direct.error?.code).toBe("42501");
    const { data: mine } = await s.client.rpc("get_my_attempts", { _exam_id: examId });
    expect(mine![0].score).toBeNull();
    expect(mine![0].released).toBe(false);
    const { data: hidden } = await s.client.rpc("get_attempt_review", { _attempt_id: attemptId });
    expect((hidden as { released: boolean; questions?: unknown }).released).toBe(false);
    expect((hidden as { questions?: unknown }).questions).toBeUndefined();
    const grades = await s.client.from("answer_grades").select("points_awarded");
    expect(grades.data).toHaveLength(0);

    // Teacher sees everything and publishes.
    const { data: rows } = await teacher.client.rpc("get_exam_attempts", { _exam_id: examId });
    expect(Number(rows![0].score)).toBe(4);
    expect((await s.client.rpc("publish_exam_results", { _exam_id: examId })).error?.code).toBe("42501");
    expect((await teacher.client.rpc("publish_exam_results", { _exam_id: examId })).data).toBe(1);

    const { data: released } = await s.client.rpc("get_my_attempts", { _exam_id: examId });
    expect(Number(released![0].score)).toBe(4);
    const { data: review } = await s.client.rpc("get_attempt_review", { _attempt_id: attemptId });
    expect((review as { released: boolean }).released).toBe(true);
    const notes = await sql(`select 1 from notifications where user_id = $1 and kind = 'exam_results'`, [s.id]);
    expect(notes).toHaveLength(1);
  });

  it("results cannot be published while written answers await grading", async () => {
    const teacher = await createUser(["teacher"]);
    const essay = await makeQuestion(teacher, { type: "essay" });
    const { examId, eqIds } = await makeExam(teacher, [{ id: essay.id, points: 5 }], { reviewMode: "manual" });
    const s = await createUser(["student"]);
    const attemptId = await start(s, examId);
    await save(s, attemptId, eqIds[0], { text: "جوابي" });
    await s.client.rpc("submit_exam_attempt", { _attempt_id: attemptId });
    expect((await teacher.client.rpc("publish_exam_results", { _exam_id: examId })).error?.message).toContain("grading_pending");
  });

  it("questions and points are locked once students have attempted the exam", async () => {
    const { examId, examQuestionId, teacher } = await setupExam();
    const s = await createUser(["student"]);
    await start(s, examId);
    const pts = await teacher.client.from("exam_questions").update({ points: 10 }).eq("id", examQuestionId);
    expect(pts.error?.message).toContain("exam_has_attempts");
    const del = await teacher.client.from("exam_questions").delete().eq("id", examQuestionId);
    expect(del.error?.message).toContain("exam_has_attempts");
    const reorder = await teacher.client.from("exam_questions").update({ sort_order: 5 }).eq("id", examQuestionId);
    expect(reorder.error).toBeNull();
    // The whole exam can still be deleted by its author.
    const drop = await teacher.client.from("exams").delete().eq("id", examId);
    expect(drop.error).toBeNull();
    expect(await sql(`select 1 from exams where id = $1`, [examId])).toHaveLength(0);
  });

  it("automatic grades can be recomputed after a key is corrected", async () => {
    const { examId, examQuestionId, questionId, wrong, teacher } = await setupExam();
    const s = await createUser(["student"]);
    const attemptId = await start(s, examId);
    await save(s, attemptId, examQuestionId, { choice_ids: [wrong] });
    await s.client.rpc("submit_exam_attempt", { _attempt_id: attemptId });
    await teacher.client.from("question_answer_keys").update({ correct_choice_ids: [wrong] }).eq("question_id", questionId);
    expect((await teacher.client.rpc("regrade_exam", { _exam_id: examId })).data).toBe(1);
    const [row] = await sql<{ score: string }>(`select score from exam_attempts where id = $1`, [attemptId]);
    expect(Number(row.score)).toBe(4);
  });

  it("question images are readable by students who sat the exam only", async () => {
    const { examId, questionId, teacher } = await setupExam();
    const path = `${teacher.id}/${crypto.randomUUID()}.png`;
    const png = Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000", "hex");
    const up = await teacher.client.storage.from("question-images").upload(path, png, { contentType: "image/png" });
    expect(up.error).toBeNull();
    await teacher.client.from("questions").update({ image_path: path }).eq("id", questionId);

    const s = await createUser(["student"]);
    const outsider = await createUser(["student"]);
    expect((await s.client.storage.from("question-images").createSignedUrl(path, 60)).error).not.toBeNull();
    await start(s, examId);
    expect((await s.client.storage.from("question-images").createSignedUrl(path, 60)).error).toBeNull();
    expect((await outsider.client.storage.from("question-images").createSignedUrl(path, 60)).error).not.toBeNull();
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
    const { math, l3as } = await ids();
    const { data: ex } = await teacher.client
      .from("exercises")
      .insert({ subject_id: math, level_id: l3as, title: "تمرين", statement: "احسب $\\lim_{x\\to 0} \\frac{\\sin x}{x}$", status: "published" })
      .select("id")
      .single();
    await teacher.client.from("exercise_solutions").insert({ exercise_id: ex!.id, solution: "النهاية تساوي 1" });

    const s = await createUser(["student"]);
    expect((await s.client.from("exercises").select("id").eq("id", ex!.id)).data).toHaveLength(1);
    expect((await s.client.from("exercise_solutions").select("solution").eq("exercise_id", ex!.id)).data).toHaveLength(0);
    expect((await s.client.from("exercise_progress").insert({ exercise_id: ex!.id, status: "attempted" })).error).toBeNull();
    expect((await s.client.from("exercise_solutions").select("solution").eq("exercise_id", ex!.id)).data).toHaveLength(1);

    // Search finds it with folded Arabic letters.
    const { data: found } = await s.client.rpc("search_exercises", { _q: "تمري" }).select("id").eq("id", ex!.id);
    expect(found).toHaveLength(1);

    // The author sees aggregate progress; students and other teachers do not.
    const helper = await createUser(["student"]);
    await helper.client.from("exercise_progress").insert({ exercise_id: ex!.id, status: "needs_help" });
    const { data: stats } = await teacher.client.rpc("get_exercise_stats", { _exercise_id: ex!.id });
    expect(stats?.[0]).toMatchObject({ attempted: 2, solved: 0, needs_help: 1 });
    expect((await s.client.rpc("get_exercise_stats", { _exercise_id: ex!.id })).error?.code).toBe("42501");
    const other = await createUser(["teacher"]);
    expect((await other.client.rpc("get_exercise_stats", { _exercise_id: ex!.id })).error?.code).toBe("42501");
  });
});
