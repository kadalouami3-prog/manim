import { describe, expect, it } from "vitest";
import {
  algiersLocalToIso,
  answerKeyRow,
  engineError,
  examSchema,
  formatRemaining,
  isAnswered,
  isoToAlgiersLocal,
  parseDecimal,
  parseLines,
  parseVariables,
  questionInput,
  type QuestionInput,
} from "@/features/assessments/schemas";

const SUBJECT = "6f1c2b8e-1a2b-4c3d-9e8f-0a1b2c3d4e5f";
const LEVEL = "7a2d3c9f-2b3c-4d5e-8f9a-1b2c3d4e5f60";

function question(overrides: Partial<QuestionInput>): QuestionInput {
  return {
    type: "single_choice",
    subjectId: SUBJECT,
    levelId: LEVEL,
    chapterId: "",
    prompt: "Question",
    imagePath: null,
    points: 2,
    difficulty: "medium",
    shared: false,
    tags: "",
    choices: [],
    correctBoolean: null,
    accepted: "",
    caseSensitive: false,
    numericAnswer: "",
    tolerance: "",
    relative: false,
    unit: "",
    expression: "",
    variables: "x",
    explanation: "",
    ...overrides,
  };
}

function firstIssue(input: QuestionInput) {
  const result = questionInput.safeParse(input);
  return result.success ? null : result.error.issues[0]?.message;
}

describe("number and list parsing", () => {
  it("reads decimals written the Algerian way", () => {
    expect(parseDecimal("3,14")).toBeCloseTo(3.14);
    expect(parseDecimal(" 9.81 ")).toBeCloseTo(9.81);
    expect(parseDecimal("٣٫٥")).toBeCloseTo(3.5);
    expect(parseDecimal("-2e3")).toBe(-2000);
    expect(parseDecimal("")).toBeNull();
    expect(parseDecimal("abc")).toBeNaN();
    expect(parseDecimal("1,2,3")).toBeNaN();
  });

  it("validates expression variables", () => {
    expect(parseVariables("")).toEqual(["x"]);
    expect(parseVariables("x, y")).toEqual(["x", "y"]);
    expect(parseVariables("X Y x")).toEqual(["x", "y"]);
    expect(parseVariables("e")).toBeNull();
    expect(parseVariables("xy")).toBeNull();
    expect(parseVariables("a b c d f g")).toBeNull();
  });

  it("splits accepted answers into unique lines", () => {
    expect(parseLines("  دالة أسية \n\nexp\nexp\n")).toEqual(["دالة أسية", "exp"]);
  });
});

describe("question validation", () => {
  it("requires exactly one correct option for single choice", () => {
    expect(firstIssue(question({ choices: [{ label: "A", correct: true }] }))).toBe("choicesMin");
    expect(
      firstIssue(
        question({
          choices: [
            { label: "A", correct: true },
            { label: "B", correct: true },
          ],
        }),
      ),
    ).toBe("singleCorrect");
    expect(
      firstIssue(
        question({
          choices: [
            { label: "A", correct: true },
            { label: "B", correct: false },
          ],
        }),
      ),
    ).toBeNull();
  });

  it("requires at least one correct option for multiple choice", () => {
    expect(
      firstIssue(
        question({
          type: "multiple_choice",
          choices: [
            { label: "A", correct: false },
            { label: "B", correct: false },
          ],
        }),
      ),
    ).toBe("multiCorrect");
  });

  it("checks the other answer types", () => {
    expect(firstIssue(question({ type: "true_false" }))).toBe("required");
    expect(firstIssue(question({ type: "short_answer", accepted: "\n \n" }))).toBe("required");
    expect(firstIssue(question({ type: "numeric", numericAnswer: "abc" }))).toBe("number");
    expect(firstIssue(question({ type: "numeric", numericAnswer: "9,81", tolerance: "-1" }))).toBe("number");
    expect(firstIssue(question({ type: "math_expression", expression: "" }))).toBe("required");
    expect(firstIssue(question({ type: "math_expression", expression: "2x", variables: "e" }))).toBe("variables");
    expect(firstIssue(question({ type: "essay" }))).toBeNull();
  });

  it("builds an answer key that only keeps the fields of its type", () => {
    const numeric = questionInput.parse(question({ type: "numeric", numericAnswer: "9,81", tolerance: "2", relative: true, unit: "m/s²" }));
    const key = answerKeyRow(numeric, []);
    expect(key.numeric_answer).toBeCloseTo(9.81);
    expect(key.numeric_tolerance).toBeCloseTo(0.02);
    expect(key.tolerance_is_relative).toBe(true);
    expect(key.unit).toBe("m/s²");
    expect(key.correct_choice_ids).toEqual([]);
    expect(key.expression_answer).toBeNull();

    const expression = questionInput.parse(question({ type: "math_expression", expression: "2x+1", variables: "x, y" }));
    expect(answerKeyRow(expression, ["ignored"])).toMatchObject({
      expression_answer: "2x+1",
      expression_variables: ["x", "y"],
      correct_choice_ids: [],
      numeric_answer: null,
    });
  });
});

describe("Algiers time (UTC+1, no daylight saving)", () => {
  it("converts both ways", () => {
    expect(algiersLocalToIso("2026-06-10T08:30")).toBe("2026-06-10T07:30:00.000Z");
    expect(algiersLocalToIso("2026-01-01T00:15")).toBe("2025-12-31T23:15:00.000Z");
    expect(isoToAlgiersLocal("2026-06-10T07:30:00.000Z")).toBe("2026-06-10T08:30");
    expect(algiersLocalToIso("")).toBeNull();
    expect(algiersLocalToIso("10/06/2026")).toBeNull();
    expect(isoToAlgiersLocal(null)).toBe("");
  });

  it("validates exam opening hours", () => {
    const base = {
      title: "Test",
      description: "",
      levelId: LEVEL,
      subjectId: SUBJECT,
      chapterId: "",
      courseId: "",
      kind: "quiz",
      accessType: "free",
      durationMinutes: "45",
      maxAttempts: "",
      opensAt: "2026-06-10T08:00",
      closesAt: "2026-06-10T10:00",
      shuffleQuestions: false,
      shuffleChoices: false,
      reviewMode: "immediate",
      passingScore: "",
    };
    const ok = examSchema.parse(base);
    expect(ok.durationMinutes).toBe(45);
    expect(ok.maxAttempts).toBeNull();
    expect(ok.opensAt).toBe("2026-06-10T07:00:00.000Z");

    const backwards = examSchema.safeParse({ ...base, closesAt: "2026-06-10T07:00" });
    expect(backwards.success ? null : backwards.error.issues[0]?.message).toBe("closesAfter");

    const noClose = examSchema.safeParse({ ...base, closesAt: "", reviewMode: "after_close" });
    expect(noClose.success ? null : noClose.error.issues[0]?.message).toBe("closesRequired");

    const badDuration = examSchema.safeParse({ ...base, durationMinutes: "2.5" });
    expect(badDuration.success ? null : badDuration.error.issues[0]?.message).toBe("range");
  });
});

describe("exam taking helpers", () => {
  it("knows when a question has an answer", () => {
    expect(isAnswered("single_choice", { choice_ids: ["a"] })).toBe(true);
    expect(isAnswered("multiple_choice", { choice_ids: [] })).toBe(false);
    expect(isAnswered("true_false", { value: false })).toBe(true);
    expect(isAnswered("numeric", { value: "  " })).toBe(false);
    expect(isAnswered("math_expression", { expression: "2x" })).toBe(true);
    expect(isAnswered("essay", { text: "حل" })).toBe(true);
    expect(isAnswered("short_answer", null)).toBe(false);
  });

  it("formats the countdown", () => {
    expect(formatRemaining(65_000)).toBe("01:05");
    expect(formatRemaining(3_725_000)).toBe("1:02:05");
    expect(formatRemaining(-5)).toBe("00:00");
  });

  it("maps database errors to known keys", () => {
    expect(engineError('new row violates: exam_closed')).toBe("exam_closed");
    expect(engineError("no_attempts_left")).toBe("no_attempts_left");
    expect(engineError("something else")).toBe("error");
    expect(engineError(undefined)).toBe("error");
  });
});
