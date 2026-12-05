import { Check, CheckCircle2, Circle, Clock, MinusCircle, XCircle } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { RichText } from "@/components/content/rich-text";
import { Badge } from "@/components/ui/badge";
import type { QuestionType } from "@/features/assessments/schemas";
import { cn, intlLocale } from "@/lib/utils";

export interface ReviewQuestion {
  id: string;
  answer_id: string | null;
  points: number;
  type: QuestionType;
  prompt: string;
  image_path: string | null;
  imageUrl?: string | null;
  choices: { id: string; label: string; correct: boolean }[];
  response: Record<string, unknown>;
  grade: { points: number; is_correct: boolean | null; feedback: string | null; auto: boolean } | null;
  key: {
    boolean: boolean | null;
    accepted: string[];
    numeric: number | null;
    tolerance: number;
    relative: boolean;
    unit: string | null;
    expression: string | null;
  };
  explanation: string | null;
}

export function gradeState(q: ReviewQuestion): "pending" | "correct" | "wrong" | "partial" {
  if (!q.grade) return "pending";
  if (q.grade.is_correct === true || Number(q.grade.points) >= Number(q.points)) return "correct";
  if (Number(q.grade.points) > 0) return "partial";
  return "wrong";
}

/** One corrected question: the student's answer, the expected answer and the explanation. */
export function AnswerReview({ q, index, children }: { q: ReviewQuestion; index: number; children?: React.ReactNode }) {
  const t = useTranslations("practice.review");
  const tq = useTranslations("assess.question");
  const locale = useLocale();
  // Physics values can be tiny or huge (6.67e-11): keep significant digits.
  const num = (v: number) => {
    const a = Math.abs(v);
    const scientific = a !== 0 && (a < 1e-3 || a >= 1e9);
    return new Intl.NumberFormat(intlLocale(locale), scientific ? { notation: "scientific", maximumSignificantDigits: 6 } : { maximumSignificantDigits: 10 }).format(v);
  };
  const state = gradeState(q);
  const selected = new Set(Array.isArray(q.response.choice_ids) ? (q.response.choice_ids as string[]) : []);
  const tone = {
    correct: "border-success/50",
    wrong: "border-danger/40",
    partial: "border-warning/50",
    pending: "border-dashed",
  }[state];

  return (
    <article className={cn("rounded-2xl border bg-card p-4 sm:p-5", tone)} aria-labelledby={`q-${q.id}`}>
      <header className="mb-3 flex flex-wrap items-center gap-2">
        <h2 id={`q-${q.id}`} className="font-semibold">
          {t("question", { n: index + 1 })}
        </h2>
        <Badge variant="outline">{tq(`types.${q.type}`)}</Badge>
        <span className="ms-auto flex items-center gap-1.5 text-sm font-semibold" data-testid="question-score">
          {state === "correct" ? <CheckCircle2 aria-hidden className="size-4 text-success" /> : null}
          {state === "wrong" ? <XCircle aria-hidden className="size-4 text-danger" /> : null}
          {state === "partial" ? <MinusCircle aria-hidden className="size-4 text-warning" /> : null}
          {state === "pending" ? <Clock aria-hidden className="size-4 text-muted-foreground" /> : null}
          {state === "pending" ? t("pending") : t("score", { got: Number(q.grade!.points), max: Number(q.points) })}
        </span>
      </header>

      <RichText source={q.prompt} />
      {q.imageUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={q.imageUrl} alt={t("figure")} className="mt-3 max-h-80 rounded-xl border bg-white object-contain" />
      ) : null}

      <div className="mt-4 flex flex-col gap-2 text-sm">
        {q.type === "single_choice" || q.type === "multiple_choice" ? (
          <ul className="flex flex-col gap-1.5">
            {q.choices.map((c) => {
              const picked = selected.has(c.id);
              return (
                <li
                  key={c.id}
                  className={cn(
                    "flex items-start gap-2 rounded-xl border px-3 py-2",
                    c.correct && "border-success bg-success-soft",
                    picked && !c.correct && "border-danger bg-danger-soft",
                  )}
                >
                  {picked ? <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0" /> : <Circle aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}
                  <span className="min-w-0 flex-1">
                    <RichText source={c.label} />
                  </span>
                  <span className="shrink-0 text-xs font-medium">
                    {picked ? t("yourChoice") : null}
                    {picked && c.correct ? " · " : null}
                    {c.correct ? t("correctChoice") : null}
                  </span>
                </li>
              );
            })}
          </ul>
        ) : null}

        {q.type === "true_false" ? (
          <>
            <Row label={t("yourAnswer")}>{typeof q.response.value === "boolean" ? (q.response.value ? tq("true") : tq("false")) : t("noAnswer")}</Row>
            {q.key.boolean !== null ? <Row label={t("expected")}>{q.key.boolean ? tq("true") : tq("false")}</Row> : null}
          </>
        ) : null}

        {q.type === "short_answer" ? (
          <>
            <Row label={t("yourAnswer")}>{String(q.response.text ?? "").trim() || t("noAnswer")}</Row>
            {q.key.accepted.length ? <Row label={t("accepted")}>{q.key.accepted.join(" · ")}</Row> : null}
          </>
        ) : null}

        {q.type === "numeric" ? (
          <>
            <Row label={t("yourAnswer")}>
              <span dir="ltr">
                {String(q.response.value ?? "").trim() || t("noAnswer")} {q.response.value && q.key.unit ? q.key.unit : ""}
              </span>
            </Row>
            {q.key.numeric !== null ? (
              <Row label={t("expected")}>
                <span dir="ltr">
                  {num(Number(q.key.numeric))} {q.key.unit ?? ""}
                  {Number(q.key.tolerance) > 0
                    ? ` (± ${q.key.relative ? `${num(Math.round(Number(q.key.tolerance) * 100000) / 1000)}%` : num(Number(q.key.tolerance))})`
                    : ""}
                </span>
              </Row>
            ) : null}
          </>
        ) : null}

        {q.type === "math_expression" ? (
          <>
            <Row label={t("yourAnswer")}>
              <code dir="ltr" className="font-mono">
                {String(q.response.expression ?? "").trim() || t("noAnswer")}
              </code>
            </Row>
            {q.key.expression ? (
              <Row label={t("expected")}>
                <code dir="ltr" className="font-mono">
                  {q.key.expression}
                </code>
              </Row>
            ) : null}
          </>
        ) : null}

        {q.type === "essay" ? (
          <div className="rounded-xl border bg-surface/60 px-3 py-2">
            <p className="mb-1 text-xs font-semibold text-muted-foreground">{t("yourAnswer")}</p>
            {String(q.response.text ?? "").trim() ? <RichText source={String(q.response.text)} /> : <p>{t("noAnswer")}</p>}
          </div>
        ) : null}
      </div>

      {q.grade?.feedback ? (
        <div className="mt-3 rounded-xl border-s-4 border-primary bg-ink-50/60 px-3 py-2 text-sm dark:bg-ink-900/40">
          <p className="mb-0.5 text-xs font-semibold text-muted-foreground">{t("feedback")}</p>
          <p className="whitespace-pre-wrap">{q.grade.feedback}</p>
        </div>
      ) : null}

      {q.explanation ? (
        <details className="mt-3 rounded-xl border px-3 py-2" open={state !== "correct"}>
          <summary className="cursor-pointer text-sm font-semibold">
            <Check aria-hidden className="me-1 inline size-4" />
            {t("explanation")}
          </summary>
          <div className="mt-2">
            <RichText source={q.explanation} />
          </div>
        </details>
      ) : null}

      {children}
    </article>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <p className="flex flex-wrap gap-x-2">
      <span className="font-semibold text-muted-foreground">{label}:</span>
      <span className="min-w-0">{children}</span>
    </p>
  );
}
