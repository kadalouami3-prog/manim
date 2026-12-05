"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { AlertTriangle, ArrowLeft, ArrowRight, Check, CloudOff, Send, Timer } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { RichText } from "@/components/content/rich-text";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { isAnswered, type AnswerResponse, type QuestionType } from "@/features/assessments/schemas";
import { saveAnswerAction, submitAttemptAction } from "@/features/assessments/student-actions";
import { useRouter } from "@/i18n/navigation";
import { localeDirection } from "@/i18n/routing";
import { cn } from "@/lib/utils";

export interface PaperQuestion {
  exam_question_id: string;
  position: number;
  type: QuestionType;
  prompt: string;
  points: number;
  unit: string | null;
  variables: string[] | null;
  choices: { id: string; label: string }[] | null;
  response: AnswerResponse | null;
}

type SaveState = "idle" | "saving" | "saved" | "error";

function formatClock(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => n.toString().padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/**
 * Takes an exam. Answers autosave (debounced, retried) through the database,
 * which refuses anything after the deadline; the clock follows the server's
 * time, and the attempt is submitted automatically when it runs out.
 */
export function ExamRunner({
  attemptId,
  title,
  deadline,
  serverNow,
  questions,
}: {
  attemptId: string;
  title: string;
  deadline: string | null;
  serverNow: string;
  questions: PaperQuestion[];
}) {
  const t = useTranslations("attempt");
  const ta = useTranslations("assess");
  const locale = useLocale();
  const router = useRouter();
  const rtl = localeDirection(locale) === "rtl";
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, AnswerResponse>>(() =>
    Object.fromEntries(questions.map((q) => [q.exam_question_id, q.response ?? {}])),
  );
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [submitting, startSubmit] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const pending = useRef(new Map<string, AnswerResponse>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finished = useRef(false);
  const flushRef = useRef<() => Promise<boolean>>(async () => true);
  const autoSubmitted = useRef(false);

  // Clock: offset between this device and the server, measured at load.
  const [offset] = useState(() => new Date(serverNow).getTime() - Date.now());
  const deadlineMs = deadline ? new Date(deadline).getTime() : null;
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    if (!deadlineMs) return;
    const id = setInterval(() => setNow(Date.now() + offset), 1000);
    return () => clearInterval(id);
  }, [deadlineMs, offset]);
  const remaining = deadlineMs ? deadlineMs - now : null;

  const flush = useCallback(async (): Promise<boolean> => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    const batch = [...pending.current.entries()];
    if (!batch.length) return true;
    pending.current.clear();
    setSaveState("saving");
    let ok = true;
    for (const [id, response] of batch) {
      const result = await saveAnswerAction(attemptId, id, response);
      if (!result.ok) {
        if (result.error === "attempt_closed") {
          finished.current = true;
          toast.error(t("closed"));
          router.replace(`/dashboard/student/attempts/${attemptId}`);
          router.refresh();
          return false;
        }
        // Keep the newest value for a later retry unless the student changed it again.
        if (!pending.current.has(id)) pending.current.set(id, response);
        ok = false;
      }
    }
    setSaveState(ok ? "saved" : "error");
    if (!ok && !timer.current) timer.current = setTimeout(() => void flushRef.current(), 4000);
    return ok;
  }, [attemptId, router, t]);
  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);

  const update = useCallback(
    (id: string, response: AnswerResponse, delay = 800) => {
      setAnswers((prev) => ({ ...prev, [id]: response }));
      pending.current.set(id, response);
      // Never show "saved" while a newer answer is still waiting to be sent.
      setSaveState("saving");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void flush(), delay);
    },
    [flush],
  );

  const submit = useCallback(
    (auto = false) => {
      if (finished.current) return;
      startSubmit(async () => {
        await flush();
        const result = await submitAttemptAction(attemptId);
        if (result.ok || result.error === "attempt_closed") {
          finished.current = true;
          toast.success(auto ? t("timeUp") : t("submitted"));
          router.replace(`/dashboard/student/attempts/${attemptId}`);
          router.refresh();
        } else {
          toast.error(t("submitError"));
        }
      });
    },
    [attemptId, flush, router, t],
  );

  // Time is up: submit what we have (the server would close it anyway).
  useEffect(() => {
    if (remaining !== null && remaining <= 0 && !finished.current && !autoSubmitted.current) {
      autoSubmitted.current = true;
      submit(true);
    }
  }, [remaining, submit]);

  // Warn before leaving with unsaved answers; save when the tab is hidden.
  useEffect(() => {
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (pending.current.size && !finished.current) e.preventDefault();
    };
    const hidden = () => {
      if (document.visibilityState === "hidden") void flush();
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, [flush]);

  const q = questions[index];
  const answer = answers[q.exam_question_id] ?? {};
  const answeredCount = questions.filter((x) => isAnswered(x.type, answers[x.exam_question_id])).length;
  const unanswered = questions.length - answeredCount;
  const Prev = rtl ? ArrowRight : ArrowLeft;
  const Next = rtl ? ArrowLeft : ArrowRight;
  const low = remaining !== null && remaining < 60_000;

  return (
    <div className="flex flex-col gap-4">
      <div className="sticky top-16 z-20 -mx-4 flex flex-wrap items-center gap-3 border-b bg-card/95 px-4 py-2.5 backdrop-blur sm:mx-0 sm:rounded-2xl sm:border">
        <h1 className="min-w-0 flex-1 truncate font-bold">{title}</h1>
        <span className="text-sm text-muted-foreground" aria-live="polite">
          {saveState === "saving" ? (
            <span className="inline-flex items-center gap-1">
              <Spinner className="size-3.5" />
              {t("saving")}
            </span>
          ) : saveState === "saved" ? (
            <span className="inline-flex items-center gap-1 text-success">
              <Check aria-hidden className="size-4" />
              {t("saved")}
            </span>
          ) : saveState === "error" ? (
            <span className="inline-flex items-center gap-1 text-danger">
              <CloudOff aria-hidden className="size-4" />
              {t("saveError")}
            </span>
          ) : null}
        </span>
        {remaining !== null ? (
          <span
            role="timer"
            aria-label={t("timeLeft")}
            className={cn("inline-flex items-center gap-1.5 rounded-xl px-3 py-1 font-mono text-lg font-bold tabular-nums", low ? "bg-danger-soft text-danger" : "bg-surface")}
            dir="ltr"
          >
            <Timer aria-hidden className="size-4" />
            {formatClock(remaining)}
          </span>
        ) : null}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_16rem]">
        <section aria-labelledby="q-title" className="min-w-0 rounded-2xl border bg-card p-4 sm:p-6">
          <div className="mb-4 flex items-baseline justify-between gap-2">
            <h2 id="q-title" className="font-semibold text-muted-foreground">
              {t("question", { n: index + 1, total: questions.length })}
            </h2>
            <span className="text-sm font-semibold">{ta("points", { points: q.points })}</span>
          </div>
          <div className="mb-5 text-[17px]">
            <RichText source={q.prompt} />
          </div>
          <AnswerInput key={q.exam_question_id} question={q} value={answer} onChange={(r, delay) => update(q.exam_question_id, r, delay)} />

          <div className="mt-6 flex flex-wrap items-center gap-2 border-t pt-4">
            <Button type="button" variant="outline" disabled={index === 0} onClick={() => setIndex((i) => i - 1)}>
              <Prev aria-hidden />
              {t("prev")}
            </Button>
            {index < questions.length - 1 ? (
              <Button type="button" variant="secondary" onClick={() => setIndex((i) => i + 1)}>
                {t("next")}
                <Next aria-hidden />
              </Button>
            ) : null}
            <Button type="button" className="ms-auto" disabled={submitting} onClick={() => setConfirming(true)}>
              {submitting ? <Spinner /> : <Send aria-hidden />}
              {t("submit")}
            </Button>
          </div>
        </section>

        <nav aria-label={t("navigator")} className="rounded-2xl border bg-card p-3 lg:sticky lg:top-36 lg:self-start">
          <p className="mb-2 text-sm text-muted-foreground">{t("progress", { done: answeredCount, total: questions.length })}</p>
          <ol className="grid grid-cols-8 gap-1.5 lg:grid-cols-5">
            {questions.map((x, i) => {
              const done = isAnswered(x.type, answers[x.exam_question_id]);
              return (
                <li key={x.exam_question_id}>
                  <button
                    type="button"
                    onClick={() => setIndex(i)}
                    aria-current={i === index ? "step" : undefined}
                    aria-label={t("goTo", { n: i + 1 })}
                    className={cn(
                      "grid aspect-square w-full place-items-center rounded-lg border text-sm font-semibold",
                      done ? "border-primary bg-primary text-primary-foreground" : "bg-surface",
                      i === index && "ring-3 ring-ring/40",
                    )}
                  >
                    {i + 1}
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>
      </div>

      {confirming ? (
        <div role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" className="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-2xl bg-card p-5 shadow-xl">
            <h2 id="confirm-title" className="mb-2 text-lg font-bold">
              {t("submitConfirmTitle")}
            </h2>
            <p className="text-muted-foreground">{t("submitConfirm")}</p>
            {unanswered > 0 ? (
              <p className="mt-3 flex items-center gap-2 rounded-xl bg-warning-soft px-3 py-2 text-sm text-warning">
                <AlertTriangle aria-hidden className="size-4 shrink-0" />
                {t("unanswered", { count: unanswered })}
              </p>
            ) : null}
            <div className="mt-5 flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={() => setConfirming(false)} autoFocus>
                {t("keepWorking")}
              </Button>
              <Button
                type="button"
                disabled={submitting}
                onClick={() => {
                  setConfirming(false);
                  submit(false);
                }}
              >
                {t("submit")}
              </Button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function AnswerInput({
  question: q,
  value,
  onChange,
}: {
  question: PaperQuestion;
  value: AnswerResponse;
  onChange: (r: AnswerResponse, delay?: number) => void;
}) {
  const t = useTranslations("attempt");
  const ta = useTranslations("assess");

  if (q.type === "single_choice" || q.type === "multiple_choice") {
    const chosen = new Set(value.choice_ids ?? []);
    const single = q.type === "single_choice";
    return (
      <fieldset>
        <legend className="mb-2 text-sm text-muted-foreground">{single ? t("chooseOne") : t("chooseMany")}</legend>
        <div className="flex flex-col gap-2">
          {(q.choices ?? []).map((c) => (
            <label
              key={c.id}
              className={cn("flex cursor-pointer items-start gap-3 rounded-xl border p-3 hover:bg-surface", chosen.has(c.id) && "border-primary bg-ink-50 dark:bg-ink-900/50")}
            >
              <input
                type={single ? "radio" : "checkbox"}
                name={`q-${q.exam_question_id}`}
                checked={chosen.has(c.id)}
                onChange={(e) => {
                  const next = single ? (e.target.checked ? [c.id] : []) : e.target.checked ? [...chosen, c.id] : [...chosen].filter((x) => x !== c.id);
                  onChange({ choice_ids: next }, 0);
                }}
                className="mt-1 size-5 shrink-0 accent-[var(--primary)]"
              />
              <span className="min-w-0 flex-1">
                <RichText source={c.label} />
              </span>
            </label>
          ))}
        </div>
      </fieldset>
    );
  }

  if (q.type === "true_false") {
    return (
      <div role="radiogroup" aria-label={t("chooseOne")} className="grid grid-cols-2 gap-3">
        {[true, false].map((v) => (
          <label
            key={String(v)}
            className={cn("flex cursor-pointer items-center justify-center gap-2 rounded-xl border p-4 text-lg font-semibold hover:bg-surface", value.value === v && "border-primary bg-ink-50 dark:bg-ink-900/50")}
          >
            <input type="radio" name={`q-${q.exam_question_id}`} checked={value.value === v} onChange={() => onChange({ value: v }, 0)} className="size-5 accent-[var(--primary)]" />
            {v ? ta("true") : ta("false")}
          </label>
        ))}
      </div>
    );
  }

  if (q.type === "numeric") {
    return (
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold">{t("yourAnswer")}</span>
        <span className="flex items-center gap-2">
          <Input
            value={typeof value.value === "string" ? value.value : ""}
            onChange={(e) => onChange({ value: e.target.value.slice(0, 60) })}
            inputMode="decimal"
            dir="ltr"
            className="max-w-xs text-lg"
            placeholder={t("numberPlaceholder")}
          />
          {q.unit ? (
            <span className="font-medium" dir="ltr">
              {q.unit}
            </span>
          ) : null}
        </span>
      </label>
    );
  }

  if (q.type === "math_expression") {
    const vars = (q.variables ?? ["x"]).join(", ");
    return (
      <label className="flex flex-col gap-1.5">
        <span className="text-sm font-semibold">{t("yourAnswer")}</span>
        <Input
          value={value.text ?? ""}
          onChange={(e) => onChange({ text: e.target.value.slice(0, 500) })}
          dir="ltr"
          className="font-mono text-lg"
          placeholder="2x*e^(x^2)"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
        />
        <span className="text-sm text-muted-foreground">{t("expressionHint", { vars })}</span>
        {value.text?.trim() ? (
          <span className="rounded-xl border border-dashed px-3 py-2" dir="ltr">
            <RichText source={`$${toTex(value.text)}$`} />
          </span>
        ) : null}
      </label>
    );
  }

  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold">{t("yourAnswer")}</span>
      {q.type === "essay" ? (
        <Textarea value={value.text ?? ""} onChange={(e) => onChange({ text: e.target.value.slice(0, 10000) }, 1500)} dir="auto" className="min-h-56" placeholder={t("essayPlaceholder")} />
      ) : (
        <Input value={value.text ?? ""} onChange={(e) => onChange({ text: e.target.value.slice(0, 1000) })} dir="auto" placeholder={t("textPlaceholder")} />
      )}
    </label>
  );
}

/** Light conversion of a typed expression to LaTeX for the preview only (grading uses the raw text). */
export function toTex(expr: string): string {
  return expr
    .replace(/\\/g, "")
    .replace(/sqrt\(/g, "\\sqrt(")
    .replace(/\*/g, " \\cdot ")
    .replace(/\bpi\b/g, "\\pi ")
    .replace(/\b(sin|cos|tan|ln|log|exp)\b/g, "\\$1 ")
    .replace(/\^\(([^()]*)\)/g, "^{$1}")
    .replace(/\\sqrt\(([^()]*)\)/g, "\\sqrt{$1}");
}
