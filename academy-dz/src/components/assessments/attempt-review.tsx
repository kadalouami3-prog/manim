import { CheckCircle2, CircleDashed, XCircle } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { RichText } from "@/components/content/rich-text";
import { Badge } from "@/components/ui/badge";
import type { AnswerResponse, QuestionType } from "@/features/assessments/schemas";
import { cn, formatNumber } from "@/lib/utils";
import { GradeForm } from "./grade-form";

export interface ReviewQuestion {
  position: number;
  exam_question_id: string;
  answer_id: string | null;
  type: QuestionType;
  prompt: string;
  points: number;
  unit: string | null;
  response: AnswerResponse;
  choices: { id: string; label: string; is_correct: boolean | null }[] | null;
  grade: { is_correct: boolean | null; points_awarded: number; auto_graded: boolean; feedback: string | null } | null;
  needs_grading: boolean;
  correction: {
    correct_boolean: boolean | null;
    accepted_answers: string[];
    numeric_answer: number | null;
    numeric_tolerance: number;
    tolerance_is_relative: boolean;
    expression_answer: string | null;
    explanation: string | null;
  } | null;
}

export interface ReviewData {
  released: boolean;
  is_manager: boolean;
  attempt: {
    id: string;
    status: "in_progress" | "submitted" | "graded";
    attempt_number: number;
    student_id: string;
    student_name: string | null;
    started_at: string;
    submitted_at: string | null;
    score: number | null;
    max_score: number | null;
    needs_manual_grading: boolean;
  };
  exam: {
    id: string;
    title: string;
    course_id: string | null;
    kind: string;
    review_mode: "immediate" | "after_close" | "manual";
    closes_at: string | null;
    results_published_at: string | null;
    passing_score: number | null;
  };
  questions: ReviewQuestion[];
}

function Verdict({ q }: { q: ReviewQuestion }) {
  if (!q.grade) return <CircleDashed aria-hidden className="size-5 text-muted-foreground" />;
  if (q.grade.is_correct === true) return <CheckCircle2 aria-hidden className="size-5 text-success" />;
  if (q.grade.is_correct === false) return <XCircle aria-hidden className="size-5 text-danger" />;
  return <CircleDashed aria-hidden className="size-5 text-warning" />;
}

async function StudentAnswer({ q }: { q: ReviewQuestion }) {
  const t = await getTranslations("review");
  const ta = await getTranslations("assess");
  const r = q.response ?? {};
  if (q.type === "single_choice" || q.type === "multiple_choice") {
    const chosen = new Set(r.choice_ids ?? []);
    return (
      <ul className="flex flex-col gap-1.5">
        {(q.choices ?? []).map((c) => (
          <li
            key={c.id}
            className={cn(
              "flex items-start gap-2 rounded-xl border px-3 py-2",
              c.is_correct === true && "border-success bg-success-soft",
              chosen.has(c.id) && c.is_correct === false && "border-danger bg-danger-soft",
            )}
          >
            <span aria-hidden className={cn("mt-1.5 size-3 shrink-0 rounded-full border-2", chosen.has(c.id) ? "border-primary bg-primary" : "border-ink-300")} />
            <span className="min-w-0 flex-1">
              <RichText source={c.label} />
            </span>
            {chosen.has(c.id) ? <span className="text-xs font-semibold text-muted-foreground">{t("yourChoice")}</span> : null}
            {c.is_correct ? <span className="text-xs font-semibold text-success">{t("correctChoice")}</span> : null}
          </li>
        ))}
      </ul>
    );
  }
  const given =
    q.type === "true_false"
      ? typeof r.value === "boolean"
        ? r.value
          ? ta("true")
          : ta("false")
        : ""
      : q.type === "numeric"
        ? typeof r.value === "string"
          ? `${r.value}${q.unit ? ` ${q.unit}` : ""}`
          : ""
        : (r.text ?? "");
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs font-semibold text-muted-foreground">{t("yourAnswer")}</span>
      {given.trim() ? (
        q.type === "essay" ? (
          <div className="rounded-xl border bg-surface px-3 py-2 whitespace-pre-wrap" dir="auto">
            {given}
          </div>
        ) : (
          <p className="rounded-xl border bg-surface px-3 py-2 font-medium" dir={q.type === "math_expression" || q.type === "numeric" ? "ltr" : "auto"}>
            {given}
          </p>
        )
      ) : (
        <p className="text-sm text-muted-foreground italic">{t("noAnswer")}</p>
      )}
    </div>
  );
}

async function Correction({ q }: { q: ReviewQuestion }) {
  const t = await getTranslations("review");
  const ta = await getTranslations("assess");
  const c = q.correction;
  if (!c) return null;
  let expected: string | null = null;
  if (q.type === "true_false" && c.correct_boolean !== null) expected = c.correct_boolean ? ta("true") : ta("false");
  if (q.type === "short_answer" && c.accepted_answers.length) expected = c.accepted_answers.join(" ، ");
  if (q.type === "numeric" && c.numeric_answer !== null) {
    expected = `${c.numeric_answer}${q.unit ? ` ${q.unit}` : ""}`;
    if (Number(c.numeric_tolerance) > 0) {
      expected += ` (± ${c.tolerance_is_relative ? `${Number(c.numeric_tolerance) * 100}%` : c.numeric_tolerance})`;
    }
  }
  if (q.type === "math_expression" && c.expression_answer) expected = c.expression_answer;
  if (!expected && !c.explanation) return null;
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-success/40 bg-success-soft/50 px-3 py-2">
      {expected ? (
        <p>
          <span className="text-xs font-semibold text-success">{t("correctAnswer")}</span>{" "}
          <span className="font-medium" dir={q.type === "math_expression" || q.type === "numeric" ? "ltr" : "auto"}>
            {expected}
          </span>
        </p>
      ) : null}
      {c.explanation ? (
        <div>
          <span className="text-xs font-semibold text-success">{t("explanation")}</span>
          <RichText source={c.explanation} />
        </div>
      ) : null}
    </div>
  );
}

/** One attempt question by question: the student's answers, grades and (when released) corrections. */
export async function AttemptReview({ data, gradingPath }: { data: ReviewData; gradingPath?: string }) {
  const t = await getTranslations("review");
  const ta = await getTranslations("assess");
  const locale = await getLocale();
  return (
    <ol className="flex flex-col gap-4">
      {data.questions.map((q) => (
        <li key={q.exam_question_id} className="rounded-2xl border bg-card p-4">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <Verdict q={q} />
            <span className="font-semibold">{t("question", { n: q.position })}</span>
            <Badge variant="outline">{ta(`types.${q.type}`)}</Badge>
            <span className="ms-auto text-sm font-semibold">
              {q.grade && data.released
                ? t("pointsOf", { got: formatNumber(locale, Number(q.grade.points_awarded)), max: formatNumber(locale, Number(q.points)) })
                : ta("points", { points: formatNumber(locale, Number(q.points)) })}
            </span>
          </div>
          <div className="mb-3">
            <RichText source={q.prompt} />
          </div>
          <div className="flex flex-col gap-3">
            <StudentAnswer q={q} />
            {q.needs_grading && !data.is_manager ? <p className="text-sm text-warning">{t("pendingGrading")}</p> : null}
            {q.grade?.feedback && data.released ? (
              <p className="rounded-xl bg-surface px-3 py-2 text-sm">
                <span className="font-semibold">{t("feedback")}</span> {q.grade.feedback}
              </p>
            ) : null}
            {data.released ? <Correction q={q} /> : null}
            {data.is_manager && q.answer_id && gradingPath ? (
              <GradeForm
                answerId={q.answer_id}
                maxPoints={Number(q.points)}
                current={q.grade ? Number(q.grade.points_awarded) : null}
                feedback={q.grade?.feedback ?? ""}
                auto={q.grade?.auto_graded ?? false}
                needsGrading={q.needs_grading}
              />
            ) : null}
          </div>
        </li>
      ))}
    </ol>
  );
}
