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
export type Difficulty = (typeof DIFFICULTIES)[number];

export const EXAM_KINDS = ["quiz", "exam", "practice", "mock_exam"] as const;
export const REVIEW_MODES = ["immediate", "after_close", "manual"] as const;
export const SOLUTION_VISIBILITY = ["after_attempt", "always", "on_release"] as const;

export const QUESTION_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const MAX_QUESTION_IMAGE_BYTES = 5 * 1024 * 1024;

/** "3,5" / "٣٫٥" / " 3.5 " → 3.5; empty → null; anything else → NaN. */
export function parseDecimal(raw: string): number | null {
  const v = raw
    .trim()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٫,]/g, ".")
    .replace(/\s+/g, "");
  if (v === "") return null;
  return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(v) ? Number(v) : Number.NaN;
}

/** Variables of an expression answer: "x, y" → ["x","y"] (single letters, not e). */
export function parseVariables(raw: string): string[] | null {
  const vars = [...new Set(raw.split(/[\s,،;]+/).map((v) => v.trim().toLowerCase()).filter(Boolean))];
  if (vars.length === 0) return ["x"];
  if (vars.length > 5 || vars.some((v) => !/^[a-df-z]$/.test(v))) return null;
  return vars;
}

/** One accepted answer per line. */
export function parseLines(raw: string, max = 50): string[] {
  return [...new Set(raw.split("\n").map((l) => l.trim()).filter(Boolean))].slice(0, max);
}

const optionalUuid = z.union([z.literal(""), z.uuid()]);

export const questionInput = z
  .object({
    id: z.uuid().optional(),
    type: z.enum(QUESTION_TYPES),
    subjectId: z.uuid(),
    levelId: z.uuid(),
    chapterId: optionalUuid,
    prompt: z.string().trim().min(1).max(20000),
    imagePath: z.string().max(500).nullable(),
    points: z.number().positive().max(1000),
    difficulty: z.enum(DIFFICULTIES),
    shared: z.boolean(),
    tags: z.string().max(1000),
    choices: z
      .array(z.object({ id: z.uuid().optional(), label: z.string().trim().min(1).max(2000), correct: z.boolean() }))
      .max(10),
    correctBoolean: z.boolean().nullable(),
    accepted: z.string().max(10000),
    caseSensitive: z.boolean(),
    numericAnswer: z.string().max(40),
    tolerance: z.string().max(40),
    relative: z.boolean(),
    unit: z.string().trim().max(40),
    expression: z.string().trim().max(500),
    variables: z.string().max(40),
    explanation: z.string().max(50000),
  })
  .superRefine((q, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    const correct = q.choices.filter((c) => c.correct).length;
    switch (q.type) {
      case "single_choice":
        if (q.choices.length < 2) issue("choices", "choicesMin");
        else if (correct !== 1) issue("choices", "singleCorrect");
        break;
      case "multiple_choice":
        if (q.choices.length < 2) issue("choices", "choicesMin");
        else if (correct < 1) issue("choices", "multiCorrect");
        break;
      case "true_false":
        if (q.correctBoolean === null) issue("correctBoolean", "required");
        break;
      case "short_answer":
        if (parseLines(q.accepted).length === 0) issue("accepted", "required");
        break;
      case "numeric": {
        const n = parseDecimal(q.numericAnswer);
        if (n === null || Number.isNaN(n)) issue("numericAnswer", "number");
        const tol = parseDecimal(q.tolerance);
        if (tol !== null && (Number.isNaN(tol) || tol < 0)) issue("tolerance", "number");
        break;
      }
      case "math_expression":
        if (!q.expression) issue("expression", "required");
        if (parseVariables(q.variables) === null) issue("variables", "variables");
        break;
      case "essay":
        break;
    }
  });
export type QuestionInput = z.input<typeof questionInput>;

/** The answer-key row for a validated question (choice ids resolved by the caller). */
export function answerKeyRow(q: z.output<typeof questionInput>, correctChoiceIds: string[]) {
  const tolerance = parseDecimal(q.tolerance) ?? 0;
  return {
    correct_choice_ids: q.type === "single_choice" || q.type === "multiple_choice" ? correctChoiceIds : [],
    correct_boolean: q.type === "true_false" ? q.correctBoolean : null,
    accepted_answers: q.type === "short_answer" ? parseLines(q.accepted) : [],
    case_sensitive: q.type === "short_answer" ? q.caseSensitive : false,
    numeric_answer: q.type === "numeric" ? parseDecimal(q.numericAnswer) : null,
    // Relative tolerance is typed as a percentage and stored as a fraction.
    numeric_tolerance: q.type === "numeric" ? (q.relative ? tolerance / 100 : tolerance) : 0,
    tolerance_is_relative: q.type === "numeric" ? q.relative : false,
    unit: q.type === "numeric" ? q.unit || null : null,
    expression_answer: q.type === "math_expression" ? q.expression : null,
    expression_variables: q.type === "math_expression" ? (parseVariables(q.variables) ?? ["x"]) : ["x"],
    explanation: q.explanation.trim() || null,
  };
}

export { parseTags };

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

/** datetime-local value in Algiers time (UTC+1, no DST) → ISO string. */
export function algiersLocalToIso(value: string): string | null {
  if (!value) return null;
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number);
  return new Date(Date.UTC(y, mo - 1, d, h - 1, mi)).toISOString();
}

/** ISO string → datetime-local value in Algiers time. */
export function isoToAlgiersLocal(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(new Date(iso).getTime() + 60 * 60 * 1000);
  return date.toISOString().slice(0, 16);
}

const localDateTime = z
  .string()
  .trim()
  .transform((v, ctx) => {
    if (v === "") return null;
    const iso = algiersLocalToIso(v);
    if (!iso) {
      ctx.addIssue({ code: "custom", message: "date" });
      return z.NEVER;
    }
    return iso;
  });

export const examSchema = z
  .object({
    title: z.string().trim().min(2).max(200),
    description: z.string().trim().max(10000),
    levelId: z.uuid(),
    subjectId: z.uuid(),
    chapterId: optionalUuid,
    courseId: optionalUuid,
    kind: z.enum(EXAM_KINDS),
    accessType: z.enum(["free", "premium"]),
    durationMinutes: optionalInt(1, 600),
    maxAttempts: optionalInt(1, 100),
    opensAt: localDateTime,
    closesAt: localDateTime,
    shuffleQuestions: z.boolean(),
    shuffleChoices: z.boolean(),
    reviewMode: z.enum(REVIEW_MODES),
    passingScore: optionalInt(0, 100),
  })
  .superRefine((e, ctx) => {
    if (e.opensAt && e.closesAt && e.closesAt <= e.opensAt) {
      ctx.addIssue({ code: "custom", path: ["closesAt"], message: "closesAfter" });
    }
    if (e.reviewMode === "after_close" && !e.closesAt) {
      ctx.addIssue({ code: "custom", path: ["closesAt"], message: "closesRequired" });
    }
  });
export type ExamValues = z.output<typeof examSchema>;

export function examFromForm(fd: FormData) {
  return examSchema.safeParse({
    title: String(fd.get("title") ?? ""),
    description: String(fd.get("description") ?? ""),
    levelId: String(fd.get("levelId") ?? ""),
    subjectId: String(fd.get("subjectId") ?? ""),
    chapterId: String(fd.get("chapterId") ?? ""),
    courseId: String(fd.get("courseId") ?? ""),
    kind: String(fd.get("kind") ?? "quiz"),
    accessType: String(fd.get("accessType") ?? "free"),
    durationMinutes: String(fd.get("durationMinutes") ?? ""),
    maxAttempts: String(fd.get("maxAttempts") ?? ""),
    opensAt: String(fd.get("opensAt") ?? ""),
    closesAt: String(fd.get("closesAt") ?? ""),
    shuffleQuestions: fd.get("shuffleQuestions") === "on",
    shuffleChoices: fd.get("shuffleChoices") === "on",
    reviewMode: String(fd.get("reviewMode") ?? "immediate"),
    passingScore: String(fd.get("passingScore") ?? ""),
  });
}

export const exerciseSchema = z.object({
  title: z.string().trim().min(2).max(200),
  levelId: z.uuid(),
  subjectId: z.uuid(),
  chapterId: optionalUuid,
  courseId: optionalUuid,
  difficulty: z.enum(DIFFICULTIES),
  accessType: z.enum(["free", "premium"]),
  solutionVisibility: z.enum(SOLUTION_VISIBILITY),
  statement: z.string().trim().min(1).max(50000),
  hints: z.string().trim().max(10000),
  solution: z.string().trim().max(100000),
  tags: z.string().max(1000).transform(parseTags),
});
export type ExerciseValues = z.output<typeof exerciseSchema>;
export type ExerciseInput = z.input<typeof exerciseSchema>;

/* ---------------------------------------------------------------------------
 * Student responses (stored as JSON in attempt_answers.response)
 * ------------------------------------------------------------------------- */
export type Response =
  | { choice_ids: string[] }
  | { value: boolean }
  | { value: string }
  | { text: string }
  | { expression: string }
  | Record<string, never>;

/** Whether a stored response counts as answered. */
export function isAnswered(type: QuestionType, response: Record<string, unknown> | null | undefined): boolean {
  if (!response) return false;
  switch (type) {
    case "single_choice":
    case "multiple_choice":
      return Array.isArray(response.choice_ids) && response.choice_ids.length > 0;
    case "true_false":
      return typeof response.value === "boolean";
    case "numeric":
      return typeof response.value === "string" && response.value.trim() !== "";
    case "math_expression":
      return typeof response.expression === "string" && response.expression.trim() !== "";
    default:
      return typeof response.text === "string" && response.text.trim() !== "";
  }
}

/** Remaining time "1:05:09" / "04:59". */
export function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => n.toString().padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/** Maps database error messages raised by the exam engine to message keys. */
export function engineError(message: string | undefined): string {
  const known = [
    "exam_not_open",
    "exam_closed",
    "no_attempts_left",
    "exam_empty",
    "exam_key_missing",
    "exam_has_attempts",
    "attempt_closed",
    "grading_pending",
    "invalid_points",
    "invalid_expression",
    "invalid_variables",
  ];
  return known.find((k) => message?.includes(k)) ?? "error";
}
