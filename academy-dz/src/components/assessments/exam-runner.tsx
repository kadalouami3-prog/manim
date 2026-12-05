"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { AlertTriangle, CheckCircle2, Clock, CloudOff, Loader2, Send } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { RichText } from "@/components/content/rich-text";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { submitAttemptAction } from "@/features/assessments/exam-actions";
import { formatRemaining, isAnswered, type QuestionType } from "@/features/assessments/schemas";
import { useRouter } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

export interface PaperQuestion {
  id: string;
  points: number;
  type: QuestionType;
  prompt: string;
  imageUrl: string | null;
  section: string | null;
  choices: { id: string; label: string }[];
  unit: string | null;
  variables: string[] | null;
  response: Record<string, unknown> | null;
}

type SaveState = "saved" | "dirty" | "saving" | "error";

function subscribeOnline(callback: () => void) {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

/**
 * The exam paper. Answers are saved automatically to the database (which
 * refuses anything after the deadline); the timer uses the server's clock.
 */
export function ExamRunner({
  attemptId,
  examId,
  title,
  deadline,
  serverNow,
  questions,
}: {
  attemptId: string;
  examId: string;
  title: string;
  deadline: string | null;
  serverNow: string;
  questions: PaperQuestion[];
}) {
  const t = useTranslations("practice.take");
  const router = useRouter();
  const [responses, setResponses] = useState<Record<string, Record<string, unknown>>>(() =>
    Object.fromEntries(questions.map((q) => [q.id, q.response ?? {}])),
  );
  const [states, setStates] = useState<Record<string, SaveState>>({});
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, startSubmit] = useTransition();
  const [remaining, setRemaining] = useState<number | null>(null);
  const offset = useRef(0);
  const timers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const latest = useRef(responses);
  const submittedRef = useRef(false);
  const warned = useRef<Set<number>>(new Set());

  const save = useCallback(
    async (questionId: string): Promise<boolean> => {
      setStates((s) => ({ ...s, [questionId]: "saving" }));
      const { error } = await createClient().rpc("save_attempt_answer", {
        _attempt_id: attemptId,
        _exam_question_id: questionId,
        _response: latest.current[questionId] ?? {},
      });
      if (error) {
        setStates((s) => ({ ...s, [questionId]: "error" }));
        if (error.message?.includes("attempt_closed")) return false;
        return false;
      }
      setStates((s) => (s[questionId] === "saving" ? { ...s, [questionId]: "saved" } : s));
      return true;
    },
    [attemptId],
  );

  function update(questionId: string, response: Record<string, unknown>, delay = 700) {
    setResponses((r) => ({ ...r, [questionId]: response }));
    latest.current = { ...latest.current, [questionId]: response };
    setStates((s) => ({ ...s, [questionId]: "dirty" }));
    const existing = timers.current.get(questionId);
    if (existing) clearTimeout(existing);
    timers.current.set(
      questionId,
      setTimeout(() => {
        timers.current.delete(questionId);
        void save(questionId);
      }, delay),
    );
  }

  /** Saves everything not yet saved (before submitting). */
  const flush = useCallback(async () => {
    for (const [id, timer] of timers.current) {
      clearTimeout(timer);
      timers.current.delete(id);
    }
    const pending = Object.entries(states)
      .filter(([, s]) => s !== "saved")
      .map(([id]) => id);
    await Promise.all(pending.map((id) => save(id)));
  }, [save, states]);

  const submit = useCallback(
    (auto: boolean) => {
      if (submittedRef.current) return;
      submittedRef.current = true;
      startSubmit(async () => {
        await flush();
        const result = await submitAttemptAction(attemptId);
        if (result.ok) {
          if (auto) toast.info(t("timeUp"));
          else toast.success(t("submitted"));
          router.replace(`/exams/${examId}/attempts/${attemptId}`);
        } else {
          submittedRef.current = false;
          toast.error(t("submitError"));
        }
      });
    },
    [attemptId, examId, flush, router, t],
  );

  // Clock (server time) and automatic submission at the deadline.
  useEffect(() => {
    if (!deadline) return;
    offset.current = new Date(serverNow).getTime() - Date.now();
    const end = new Date(deadline).getTime();
    const tick = () => {
      const left = end - (Date.now() + offset.current);
      setRemaining(left);
      for (const mark of [5, 1]) {
        if (left <= mark * 60_000 && left > 0 && !warned.current.has(mark)) {
          warned.current.add(mark);
          toast.warning(t("minutesLeft", { count: mark }));
        }
      }
      if (left <= 0) submit(true);
    };
    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [deadline, serverNow, submit, t]);

  // Retry failed saves when the connection comes back.
  useEffect(() => {
    const on = () => {
      for (const [id, s] of Object.entries(states)) if (s === "error") void save(id);
    };
    window.addEventListener("online", on);
    return () => window.removeEventListener("online", on);
  }, [states, save]);

  // Warn before leaving with unsaved answers.
  const unsaved = Object.values(states).some((s) => s !== "saved");
  useEffect(() => {
    if (!unsaved) return;
    const handler = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [unsaved]);

  const answered = useMemo(() => questions.filter((q) => isAnswered(q.type, responses[q.id])).length, [questions, responses]);
  const saving = Object.values(states).some((s) => s === "saving" || s === "dirty");
  const failed = Object.values(states).some((s) => s === "error");
  const low = remaining !== null && remaining <= 5 * 60_000;

  return (
    <div className="mx-auto max-w-[1100px] px-4 pb-16 sm:px-6">
      <div className="sticky top-16 z-30 -mx-4 mb-6 border-b bg-background/95 px-4 py-3 backdrop-blur sm:-mx-6 sm:px-6">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h1 className="min-w-0 flex-1 truncate font-semibold">{title}</h1>
          {remaining !== null ? (
            <span
              className={cn("flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-mono text-lg font-bold tabular-nums", low ? "bg-danger-soft text-danger" : "bg-ink-50 text-ink-800 dark:bg-ink-900 dark:text-ink-100")}
              role="timer"
              aria-live={low ? "polite" : "off"}
              aria-label={t("remaining")}
              dir="ltr"
            >
              <Clock aria-hidden className="size-4" />
              {formatRemaining(remaining)}
            </span>
          ) : null}
          <span className="text-sm text-muted-foreground" aria-live="polite">
            {t("answered", { done: answered, total: questions.length })}
          </span>
          <span className="flex items-center gap-1 text-sm" role="status" aria-live="polite">
            {!online ? (
              <>
                <CloudOff aria-hidden className="size-4 text-danger" />
                <span className="text-danger">{t("offline")}</span>
              </>
            ) : failed ? (
              <>
                <AlertTriangle aria-hidden className="size-4 text-danger" />
                <span className="text-danger">{t("saveFailed")}</span>
              </>
            ) : saving ? (
              <>
                <Loader2 aria-hidden className="size-4 animate-spin text-muted-foreground" />
                <span className="text-muted-foreground">{t("saving")}</span>
              </>
            ) : Object.keys(states).length ? (
              <>
                <CheckCircle2 aria-hidden className="size-4 text-success" />
                <span className="text-success">{t("saved")}</span>
              </>
            ) : null}
          </span>
          <Button type="button" onClick={() => setConfirmOpen(true)} disabled={submitting}>
            {submitting ? <Spinner /> : <Send aria-hidden />}
            {t("submit")}
          </Button>
        </div>
        <nav aria-label={t("navigator")} className="mt-2 flex gap-1.5 overflow-x-auto pb-1">
          {questions.map((q, i) => (
            <a
              key={q.id}
              href={`#question-${i + 1}`}
              className={cn(
                "grid size-8 shrink-0 place-items-center rounded-lg border text-sm font-medium",
                isAnswered(q.type, responses[q.id]) ? "border-primary bg-primary text-primary-foreground" : "bg-card",
                states[q.id] === "error" && "border-danger",
              )}
              aria-label={`${t("question", { n: i + 1 })}${isAnswered(q.type, responses[q.id]) ? ` — ${t("isAnswered")}` : ""}`}
            >
              {i + 1}
            </a>
          ))}
        </nav>
      </div>

      <ol className="flex flex-col gap-5">
        {questions.map((q, i) => (
          <li key={q.id} id={`question-${i + 1}`} className="scroll-mt-48">
            {q.section && q.section !== questions[i - 1]?.section ? <h2 className="mb-2 text-lg font-bold">{q.section}</h2> : null}
            <fieldset className="rounded-2xl border bg-card p-4 sm:p-5">
              <legend className="sr-only">{t("question", { n: i + 1 })}</legend>
              <div className="mb-3 flex items-center gap-2">
                <span className="grid size-8 place-items-center rounded-full bg-ink-50 text-sm font-bold text-ink-800 dark:bg-ink-900 dark:text-ink-100">{i + 1}</span>
                <span className="text-sm text-muted-foreground">{t("points", { count: Number(q.points) })}</span>
                {states[q.id] === "error" ? <span className="ms-auto text-xs text-danger">{t("notSaved")}</span> : null}
              </div>
              <RichText source={q.prompt} />
              {q.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={q.imageUrl} alt={t("figure", { n: i + 1 })} className="mt-3 max-h-96 w-auto rounded-xl border bg-white object-contain" />
              ) : null}
              <div className="mt-4">
                <AnswerInput q={q} index={i} response={responses[q.id] ?? {}} onChange={(r, delay) => update(q.id, r, delay)} />
              </div>
            </fieldset>
          </li>
        ))}
      </ol>

      <div className="mt-8 flex justify-center">
        <Button type="button" size="lg" onClick={() => setConfirmOpen(true)} disabled={submitting}>
          {submitting ? <Spinner /> : <Send aria-hidden />}
          {t("submit")}
        </Button>
      </div>

      <Modal open={confirmOpen} onOpenChange={setConfirmOpen} title={t("confirmTitle")} description={t("confirmText")}>
        <div className="flex flex-col gap-4">
          {answered < questions.length ? (
            <p className="flex items-center gap-2 rounded-xl bg-warning-soft px-3 py-2 text-sm text-warning">
              <AlertTriangle aria-hidden className="size-4 shrink-0" />
              {t("unanswered", { count: questions.length - answered })}
            </p>
          ) : (
            <p className="text-sm">{t("allAnswered")}</p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={submitting}
              onClick={() => {
                setConfirmOpen(false);
                submit(false);
              }}
            >
              {submitting ? <Spinner /> : <Send aria-hidden />}
              {t("confirmSubmit")}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setConfirmOpen(false)}>
              {t("keepWorking")}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function AnswerInput({
  q,
  index,
  response,
  onChange,
}: {
  q: PaperQuestion;
  index: number;
  response: Record<string, unknown>;
  onChange: (response: Record<string, unknown>, delay?: number) => void;
}) {
  const t = useTranslations("practice.take");
  const tq = useTranslations("assess.question");
  const label = t("answerFor", { n: index + 1 });
  const choiceIds = Array.isArray(response.choice_ids) ? (response.choice_ids as string[]) : [];

  switch (q.type) {
    case "single_choice":
    case "multiple_choice":
      return (
        <div role={q.type === "single_choice" ? "radiogroup" : "group"} aria-label={label} className="flex flex-col gap-2">
          {q.type === "multiple_choice" ? <p className="text-sm text-muted-foreground">{t("multipleHint")}</p> : null}
          {q.choices.map((c) => {
            const checked = choiceIds.includes(c.id);
            return (
              <label
                key={c.id}
                className="flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-3 transition-colors hover:bg-surface has-[:checked]:border-primary has-[:checked]:bg-ink-50 dark:has-[:checked]:bg-ink-900/40"
              >
                <input
                  type={q.type === "single_choice" ? "radio" : "checkbox"}
                  name={`q-${q.id}`}
                  checked={checked}
                  onChange={(e) => {
                    const next =
                      q.type === "single_choice" ? [c.id] : e.target.checked ? [...choiceIds, c.id] : choiceIds.filter((id) => id !== c.id);
                    onChange({ choice_ids: next }, 0);
                  }}
                  className="mt-1 size-5 shrink-0 accent-[var(--primary)]"
                />
                <span className="min-w-0 flex-1">
                  <RichText source={c.label} />
                </span>
              </label>
            );
          })}
        </div>
      );
    case "true_false":
      return (
        <div role="radiogroup" aria-label={label} className="grid grid-cols-2 gap-2">
          {([true, false] as const).map((v) => (
            <label key={String(v)} className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 py-3 font-semibold has-[:checked]:border-primary has-[:checked]:bg-ink-50 dark:has-[:checked]:bg-ink-900/40">
              <input type="radio" name={`q-${q.id}`} checked={response.value === v} onChange={() => onChange({ value: v }, 0)} className="size-5 accent-[var(--primary)]" />
              {v ? tq("true") : tq("false")}
            </label>
          ))}
        </div>
      );
    case "short_answer":
      return <Input aria-label={label} value={String(response.text ?? "")} onChange={(e) => onChange({ text: e.target.value })} maxLength={500} dir="auto" placeholder={t("shortPlaceholder")} />;
    case "numeric":
      return (
        <div className="flex items-center gap-2">
          <Input aria-label={label} value={String(response.value ?? "")} onChange={(e) => onChange({ value: e.target.value })} inputMode="decimal" dir="ltr" maxLength={60} className="max-w-56" placeholder="3,14" />
          {q.unit ? (
            <span className="font-medium" dir="ltr">
              {q.unit}
            </span>
          ) : null}
        </div>
      );
    case "math_expression":
      return (
        <div className="flex flex-col gap-1.5">
          <Input
            aria-label={label}
            aria-describedby={`hint-${q.id}`}
            value={String(response.expression ?? "")}
            onChange={(e) => onChange({ expression: e.target.value })}
            dir="ltr"
            maxLength={500}
            className="font-mono"
            placeholder="2*x^2 + 3*x - 1"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
          />
          <p id={`hint-${q.id}`} className="text-xs text-muted-foreground">
            {t("expressionHint", { vars: (q.variables ?? ["x"]).join("، ") })}
          </p>
        </div>
      );
    case "essay":
      return (
        <div className="flex flex-col gap-1.5">
          <Textarea aria-label={label} value={String(response.text ?? "")} onChange={(e) => onChange({ text: e.target.value }, 1200)} maxLength={15000} dir="auto" className="min-h-40" placeholder={t("essayPlaceholder")} />
          {String(response.text ?? "").includes("$") ? (
            <div className="rounded-xl border bg-surface/50 px-3 py-2 text-sm">
              <RichText source={String(response.text)} />
            </div>
          ) : null}
        </div>
      );
  }
}
