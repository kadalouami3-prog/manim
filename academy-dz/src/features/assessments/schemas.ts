import { z } from "zod";
import { parseTags } from "@/features/courses/schemas";

export const QUESTION_TYPES = [
  "single_choice",
  "multiple_choice",
  "true_false",
  "short_answer",
  "numeric",
  "math_expression",
  "essay",
] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export const DIFFICULTIES = ["easy", "medium", "hard"] as const;
export const EXAM_KINDS = ["quiz", "exam", "practice", "mock_exam"] as const;
export const REVIEW_MODES = ["immediate", "after_close", "manual"] as const;
export const SOLUTION_VISIBILITY = ["always", "after_attempt", "on_release"] as const;

/** Accepts "9,81" as well as "9.81" (Algerian keyboards and habits). */
export function parseDecimal(raw: string): number | null {
  const v = raw.trim().replace(/\s+/g, "").replace(",", ".");
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d{1,3})?$/i.test(v)) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

const choiceSchema = z.object({
  id: z.uuid().nullable(),
  label: z.string().trim().min(1).max(2000),
  correct: z.boolean(),
});

export const questionSchema = z
  .object({
    id: z.uuid().nullable(),
    subjectId: z.uuid(),
    levelId: z.uuid(),
    type: z.enum(QUESTION_TYPES),
    prompt: z.string().trim().min(1).max(20000),
    points: z.number().positive().max(1000),
    difficulty: z.enum(DIFFICULTIES),
    shared: z.boolean(),
    tags: z.string().max(1000).transform(parseTags),
    choices: z.array(choiceSchema).max(10),
    correctBoolean: z.boolean().nullable(),
    acceptedAnswers: z.array(z.string().trim().min(1).max(200)).max(50),
    caseSensitive: z.boolean(),
    numericAnswer: z.number().nullable(),
    numericTolerance: z.number().min(0),
    toleranceRelative: z.boolean(),
    unit: z.string().trim().max(40),
    expression: z.string().trim().max(500),
    variables: z.array(z.string().regex(/^[a-df-z]$/)).min(1).max(5),
    explanation: z.string().trim().max(50000),
  })
  .superRefine((q, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    if (q.type === "single_choice" || q.type === "multiple_choice") {
      if (q.choices.length < 2) issue("choices", "needChoices");
      const correct = q.choices.filter((c) => c.correct).length;
      if (correct === 0 || (q.type === "single_choice" && correct !== 1)) issue("choices", "needCorrect");
    }
    if (q.type === "true_false" && q.correctBoolean === null) issue("correctBoolean", "required");
    if (q.type === "short_answer" && q.acceptedAnswers.length === 0) issue("acceptedAnswers", "required");
    if (q.type === "numeric" && q.numericAnswer === null) issue("numericAnswer", "required");
    if (q.type === "math_expression" && !q.expression) issue("expression", "required");
  });

export type QuestionInput = z.input<typeof questionSchema>;

/** The JSON document public.save_question expects. */
export function questionPayload(q: z.output<typeof questionSchema>) {
  return {
    subject_id: q.subjectId,
    level_id: q.levelId,
    type: q.type,
    prompt: q.prompt,
    default_points: q.points,
    difficulty: q.difficulty,
    is_shared: q.shared,
    tags: q.tags,
    choices: q.choices.map((c) => ({ id: c.id, label: c.label, correct: c.correct })),
    key: {
      correct_boolean: q.correctBoolean,
      accepted_answers: q.acceptedAnswers,
      case_sensitive: q.caseSensitive,
      numeric_answer: q.numericAnswer,
      numeric_tolerance: q.numericTolerance,
      tolerance_is_relative: q.toleranceRelative,
      unit: q.unit,
      expression_answer: q.expression,
      expression_variables: [...new Set(q.variables)],
      explanation: q.explanation,
    },
  };
}

export const exerciseSchema = z.object({
  id: z.uuid().nullable(),
  courseId: z.uuid(),
  title: z.string().trim().min(2).max(200),
  statement: z.string().trim().min(1).max(50000),
  solution: z.string().trim().max(100000),
  hints: z.string().trim().max(10000),
  difficulty: z.enum(DIFFICULTIES),
  lessonId: z.union([z.literal(""), z.uuid()]),
  chapterId: z.union([z.literal(""), z.uuid()]),
  visibility: z.enum(SOLUTION_VISIBILITY),
  released: z.boolean(),
  published: z.boolean(),
});
export type ExerciseInput = z.input<typeof exerciseSchema>;

const optionalInt = (min: number, max: number) =>
  z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (v === "") return null;
      const n = Number(v);
      if (!Number.isInteger(n) || n < min || n > max) {
        ctx.addIssue({ code: "custom", message: "range" });
        return z.NEVER;
      }
      return n;
    });

/** datetime-local value ("2026-12-04T10:30") interpreted in Algeria (UTC+1, no DST). */
export const optionalDateTime = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (v === "") return null;
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v)) {
      ctx.addIssue({ code: "custom", message: "date" });
      return z.NEVER;
    }
    const d = new Date(`${v}:00+01:00`);
    if (Number.isNaN(d.getTime())) {
      ctx.addIssue({ code: "custom", message: "date" });
      return z.NEVER;
    }
    return d.toISOString();
  });

export const examSchema = z
  .object({
    id: z.uuid().nullable(),
    courseId: z.uuid(),
    title: z.string().trim().min(2).max(200),
    description: z.string().trim().max(10000),
    kind: z.enum(EXAM_KINDS),
    chapterId: z.union([z.literal(""), z.uuid()]),
    durationMinutes: optionalInt(1, 600),
    opensAt: optionalDateTime,
    closesAt: optionalDateTime,
    maxAttempts: optionalInt(1, 100),
    shuffleQuestions: z.boolean(),
    shuffleChoices: z.boolean(),
    reviewMode: z.enum(REVIEW_MODES),
    passingScore: optionalInt(0, 100),
    published: z.boolean(),
  })
  .superRefine((e, ctx) => {
    if (e.opensAt && e.closesAt && e.closesAt <= e.opensAt) ctx.addIssue({ code: "custom", path: ["closesAt"], message: "order" });
    if (e.reviewMode === "after_close" && !e.closesAt) ctx.addIssue({ code: "custom", path: ["closesAt"], message: "required" });
  });
export type ExamInput = z.input<typeof examSchema>;

/** Converts an ISO timestamp to the value of an <input type="datetime-local"> in Algerian time. */
export function toAlgiersInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(new Date(iso).getTime() + 60 * 60 * 1000);
  return d.toISOString().slice(0, 16);
}

/** Answer documents stored in attempt_answers.response, per question type. */
export interface AnswerResponse {
  choice_ids?: string[];
  value?: boolean | string;
  text?: string;
}

export function isAnswered(type: QuestionType, r: AnswerResponse | null | undefined): boolean {
  if (!r) return false;
  switch (type) {
    case "single_choice":
    case "multiple_choice":
      return (r.choice_ids?.length ?? 0) > 0;
    case "true_false":
      return typeof r.value === "boolean";
    case "numeric":
      return typeof r.value === "string" && r.value.trim() !== "";
    default:
      return typeof r.text === "string" && r.text.trim() !== "";
  }
}

/** Stable error codes raised by the exam engine (see the migration). */
export const ENGINE_ERRORS = ["exam_not_open", "no_attempts_left", "exam_empty", "attempt_closed", "exam_locked", "invalid_points"] as const;
export type EngineError = (typeof ENGINE_ERRORS)[number] | "denied" | "error";

export function engineError(error: { message?: string; code?: string } | null): EngineError {
  if (!error) return "error";
  const known = ENGINE_ERRORS.find((e) => e === error.message);
  if (known) return known;
  return error.code === "42501" ? "denied" : "error";
}

/** The question editor's state (also built on the server for new questions). */
export interface QuestionInitial {
  id: string | null;
  subjectId: string;
  levelId: string;
  type: QuestionType;
  prompt: string;
  points: number;
  difficulty: (typeof DIFFICULTIES)[number];
  shared: boolean;
  tags: string[];
  choices: { id: string | null; label: string; correct: boolean }[];
  correctBoolean: boolean | null;
  acceptedAnswers: string[];
  caseSensitive: boolean;
  numericAnswer: number | null;
  numericTolerance: number;
  toleranceRelative: boolean;
  unit: string;
  expression: string;
  variables: string[];
  explanation: string;
}

export const emptyQuestion = (subjectId: string, levelId: string): QuestionInitial => ({
  id: null,
  subjectId,
  levelId,
  type: "single_choice",
  prompt: "",
  points: 1,
  difficulty: "medium",
  shared: false,
  tags: [],
  choices: [
    { id: null, label: "", correct: true },
    { id: null, label: "", correct: false },
  ],
  correctBoolean: null,
  acceptedAnswers: [],
  caseSensitive: false,
  numericAnswer: null,
  numericTolerance: 0,
  toleranceRelative: false,
  unit: "",
  expression: "",
  variables: ["x"],
  explanation: "",
});
