"use client";

import { useMemo, useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Archive, ExternalLink, EyeOff, Library, Plus, Send, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { RichText } from "@/components/content/rich-text";
import { STATUS_VARIANT, type CourseStatus } from "@/components/courses/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import {
  addExamQuestionsAction,
  deleteExamAction,
  removeExamQuestionAction,
  reorderExamQuestionsAction,
  setExamQuestionPointsAction,
  setExamStatusAction,
} from "@/features/assessments/exam-actions";
import type { QuestionType } from "@/features/assessments/schemas";
import { Link, useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

export interface BuilderQuestion {
  id: string; // exam_questions.id
  questionId: string;
  points: number;
  type: QuestionType;
  prompt: string;
  keyMissing: boolean;
}
export interface BankItem {
  id: string;
  type: QuestionType;
  prompt: string;
  points: number;
  mine: boolean;
}

function excerpt(text: string, max = 160) {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max)}…` : flat;
}

export function ExamQuestions({ examId, questions, bank, locked }: { examId: string; questions: BuilderQuestion[]; bank: BankItem[]; locked: boolean }) {
  const t = useTranslations("assess.builder");
  const tq = useTranslations("assess.question");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState("");
  const total = questions.reduce((sum, q) => sum + q.points, 0);
  const inExam = useMemo(() => new Set(questions.map((q) => q.questionId)), [questions]);
  const available = bank.filter((b) => !inExam.has(b.id) && (!filter.trim() || b.prompt.toLowerCase().includes(filter.trim().toLowerCase())));

  function run(action: () => Promise<{ ok: boolean; error?: string }>, success?: string) {
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
        if (success) toast.success(success);
        router.refresh();
      } else {
        toast.error(result.error === "exam_has_attempts" ? t("locked") : t("error"));
      }
    });
  }

  function move(index: number, delta: number) {
    const ids = questions.map((q) => q.id);
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    run(() => reorderExamQuestionsAction(examId, ids));
  }

  return (
    <div className="flex flex-col gap-3">
      {locked ? <p className="rounded-xl bg-warning-soft px-3 py-2 text-sm text-warning">{t("locked")}</p> : null}
      {questions.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <ol className="flex flex-col gap-2">
          {questions.map((q, index) => (
            <li key={q.id} className={cn("rounded-xl border bg-card p-3", q.keyMissing && "border-danger")}>
              <div className="flex flex-wrap items-start gap-2">
                <span className="grid size-7 shrink-0 place-items-center rounded-full bg-ink-50 text-sm font-semibold text-ink-800 dark:bg-ink-900 dark:text-ink-100">
                  {index + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{tq(`types.${q.type}`)}</Badge>
                    {q.keyMissing ? <Badge variant="danger">{t("keyMissing")}</Badge> : null}
                  </div>
                  <div className="line-clamp-3 text-sm">
                    <RichText source={excerpt(q.prompt, 300)} />
                  </div>
                </div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 border-t pt-2">
                <label className="flex items-center gap-1.5 text-sm">
                  <span>{t("points")}</span>
                  <Input
                    key={`${q.id}-${q.points}`}
                    defaultValue={q.points}
                    inputMode="decimal"
                    dir="ltr"
                    disabled={locked || pending}
                    aria-label={`${t("points")}: ${t("question", { n: index + 1 })}`}
                    className="h-9 w-20 text-center"
                    onBlur={(e) => {
                      const value = Number(e.target.value.replace(",", "."));
                      if (value !== q.points) run(() => setExamQuestionPointsAction(examId, q.id, value), t("pointsSaved"));
                    }}
                  />
                </label>
                <div className="ms-auto flex items-center gap-1">
                  <Button type="button" size="icon" variant="ghost" className="size-9" disabled={pending || index === 0} onClick={() => move(index, -1)} aria-label={`${t("moveUp")}: ${t("question", { n: index + 1 })}`}>
                    <ArrowUp aria-hidden />
                  </Button>
                  <Button type="button" size="icon" variant="ghost" className="size-9" disabled={pending || index === questions.length - 1} onClick={() => move(index, 1)} aria-label={`${t("moveDown")}: ${t("question", { n: index + 1 })}`}>
                    <ArrowDown aria-hidden />
                  </Button>
                  <Button asChild size="sm" variant="ghost">
                    <Link href={`/dashboard/teacher/questions/${q.questionId}`}>{t("edit")}</Link>
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    className="size-9 text-danger"
                    disabled={locked || pending}
                    onClick={() => run(() => removeExamQuestionAction(examId, q.id), t("removed"))}
                    aria-label={`${t("remove")}: ${t("question", { n: index + 1 })}`}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
      <p className="text-sm font-medium">{t("total", { points: total, count: questions.length })}</p>
      {!locked ? (
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline">
            <Link href={`/dashboard/teacher/questions/new?exam=${examId}`}>
              <Plus aria-hidden />
              {t("newQuestion")}
            </Link>
          </Button>
          <Button type="button" variant="outline" onClick={() => setPickerOpen(true)}>
            <Library aria-hidden />
            {t("fromBank")}
          </Button>
        </div>
      ) : null}

      <Modal open={pickerOpen} onOpenChange={setPickerOpen} title={t("fromBank")} description={t("fromBankHint")}>
        <div className="flex flex-col gap-3">
          <Input type="search" placeholder={t("search")} aria-label={t("search")} value={filter} onChange={(e) => setFilter(e.target.value)} />
          {available.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">{t("bankEmpty")}</p>
          ) : (
            <ul className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto">
              {available.map((b) => (
                <li key={b.id}>
                  <label className="flex cursor-pointer items-start gap-3 rounded-xl border p-3 has-[:checked]:border-primary has-[:checked]:bg-ink-50 dark:has-[:checked]:bg-ink-900/40">
                    <input
                      type="checkbox"
                      className="mt-1 size-5 accent-[var(--primary)]"
                      checked={selected.has(b.id)}
                      onChange={(e) =>
                        setSelected((s) => {
                          const next = new Set(s);
                          if (e.target.checked) next.add(b.id);
                          else next.delete(b.id);
                          return next;
                        })
                      }
                    />
                    <span className="min-w-0 flex-1">
                      <span className="mb-1 flex flex-wrap gap-2">
                        <Badge variant="outline">{tq(`types.${b.type}`)}</Badge>
                        {!b.mine ? <Badge>{t("sharedBadge")}</Badge> : null}
                      </span>
                      <span className="block text-sm">{excerpt(b.prompt)}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          <Button
            type="button"
            disabled={pending || selected.size === 0}
            onClick={() =>
              startTransition(async () => {
                const result = await addExamQuestionsAction(examId, [...selected]);
                if (result.ok) {
                  toast.success(t("added", { count: selected.size }));
                  setSelected(new Set());
                  setPickerOpen(false);
                  router.refresh();
                } else toast.error(result.error === "exam_has_attempts" ? t("locked") : t("error"));
              })
            }
          >
            {pending ? <Spinner /> : <Plus aria-hidden />}
            {t("addSelected", { count: selected.size })}
          </Button>
        </div>
      </Modal>
    </div>
  );
}

export function ExamStatusPanel({ examId, status, attempts }: { examId: string; status: CourseStatus; attempts: number }) {
  const t = useTranslations("assess.builder");
  const tc = useTranslations();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function set(next: "draft" | "published" | "archived") {
    startTransition(async () => {
      const result = await setExamStatusAction(examId, next);
      if (result.ok) {
        toast.success(t(`status.${next}`));
        router.refresh();
      } else {
        const known = ["exam_empty", "exam_key_missing"];
        toast.error(known.includes(result.error) ? t(`errors.${result.error}`) : t("error"));
      }
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Badge variant={STATUS_VARIANT[status]}>{tc(`courses.status.${status}`)}</Badge>
        <span className="text-sm text-muted-foreground">{t("attemptsCount", { count: attempts })}</span>
      </div>
      <p className="text-sm text-muted-foreground">{status === "published" ? t("publishedHint") : t("draftHint")}</p>
      <div className="flex flex-wrap gap-2">
        {status !== "published" ? (
          <Button type="button" disabled={pending} onClick={() => set("published")}>
            {pending ? <Spinner /> : <Send aria-hidden />}
            {t("publish")}
          </Button>
        ) : (
          <>
            <Button asChild variant="outline">
              <Link href={`/exams/${examId}`}>
                <ExternalLink aria-hidden />
                {t("open")}
              </Link>
            </Button>
            <Button type="button" variant="ghost" disabled={pending} onClick={() => set("draft")}>
              <EyeOff aria-hidden />
              {t("unpublish")}
            </Button>
          </>
        )}
        {status !== "archived" && attempts > 0 ? (
          <Button type="button" variant="ghost" disabled={pending} onClick={() => set("archived")}>
            <Archive aria-hidden />
            {t("archive")}
          </Button>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          className="text-danger"
          disabled={pending}
          onClick={() => {
            if (!window.confirm(attempts > 0 ? t("deleteConfirmAttempts", { count: attempts }) : t("deleteConfirm"))) return;
            startTransition(async () => {
              const result = await deleteExamAction(examId);
              if (!result.ok) toast.error(t("error"));
            });
          }}
        >
          <Trash2 aria-hidden />
          {t("delete")}
        </Button>
      </div>
    </div>
  );
}
