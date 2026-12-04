"use client";

import { useMemo, useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Lock, Plus, Search, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { RichText } from "@/components/content/rich-text";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { addExamQuestionAction, removeExamQuestionAction, reorderExamQuestionsAction, setExamQuestionPointsAction } from "@/features/assessments/actions";
import { parseDecimal, type QuestionType } from "@/features/assessments/schemas";
import { Link, useRouter } from "@/i18n/navigation";

export interface ExamQuestionItem {
  id: string;
  questionId: string;
  points: number;
  type: QuestionType;
  prompt: string;
}
export interface BankItem {
  id: string;
  type: QuestionType;
  prompt: string;
  points: number;
  shared: boolean;
}

/**
 * The questions of an exam: points, order, removal, and a picker over the
 * teacher's question bank. Frozen (read-only) once students have attempts.
 */
export function ExamQuestions({
  examId,
  items,
  bank,
  locked,
  newQuestionHref,
}: {
  examId: string;
  items: ExamQuestionItem[];
  bank: BankItem[];
  locked: boolean;
  newQuestionHref: string;
}) {
  const t = useTranslations("exams.questions");
  const ta = useTranslations("assess");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [filter, setFilter] = useState("");
  const [points, setPoints] = useState<Record<string, string>>({});
  const used = useMemo(() => new Set(items.map((i) => i.questionId)), [items]);
  const available = bank.filter((b) => !used.has(b.id) && (!filter.trim() || b.prompt.toLowerCase().includes(filter.trim().toLowerCase())));
  const total = items.reduce((sum, i) => sum + i.points, 0);

  function run(fn: () => Promise<{ ok: boolean; error?: string }>, success?: string) {
    startTransition(async () => {
      const result = await fn();
      if (result.ok) {
        if (success) toast.success(success);
        router.refresh();
      } else toast.error(result.error === "exam_locked" ? t("locked") : t("error"));
    });
  }

  function move(index: number, delta: number) {
    const ids = items.map((i) => i.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(index + delta, 0, moved);
    run(() => reorderExamQuestionsAction(examId, ids));
  }

  function savePoints(item: ExamQuestionItem) {
    const raw = points[item.id];
    if (raw === undefined) return;
    const value = parseDecimal(raw);
    if (value === null || value <= 0 || value > 1000) {
      toast.error(t("pointsInvalid"));
      return;
    }
    if (value === item.points) return;
    run(() => setExamQuestionPointsAction(examId, item.id, value), t("pointsSaved"));
  }

  return (
    <div className="flex flex-col gap-5">
      {locked ? (
        <p className="flex items-center gap-2 rounded-xl bg-warning-soft px-3 py-2 text-sm text-warning">
          <Lock aria-hidden className="size-4 shrink-0" />
          {t("locked")}
        </p>
      ) : null}
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm text-muted-foreground">{t("count", { count: items.length })}</p>
        <p className="font-semibold">{t("total", { points: total })}</p>
      </div>

      {items.length === 0 ? (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">{t("empty")}</p>
      ) : (
        <ol className="flex flex-col gap-2">
          {items.map((item, i) => (
            <li key={item.id} className="flex flex-col gap-2 rounded-xl border bg-card p-3 sm:flex-row sm:items-start">
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-ink-50 text-xs font-semibold dark:bg-ink-900/60">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <Badge className="mb-1">{ta(`types.${item.type}`)}</Badge>
                <div className="line-clamp-3 text-[15px]">
                  <RichText source={item.prompt} />
                </div>
              </div>
              <div className="flex items-center gap-1">
                <label className="flex items-center gap-1 text-sm">
                  <span className="sr-only">{t("points")}</span>
                  <Input
                    value={points[item.id] ?? String(item.points)}
                    onChange={(e) => setPoints((p) => ({ ...p, [item.id]: e.target.value }))}
                    onBlur={() => savePoints(item)}
                    disabled={locked || pending}
                    inputMode="decimal"
                    dir="ltr"
                    className="h-10 w-20 text-center"
                    aria-label={t("pointsFor", { n: i + 1 })}
                  />
                  <span className="text-muted-foreground">{t("pointsShort")}</span>
                </label>
                <Button type="button" variant="ghost" size="icon" aria-label={t("moveUp")} disabled={pending || i === 0} onClick={() => move(i, -1)}>
                  <ArrowUp aria-hidden />
                </Button>
                <Button type="button" variant="ghost" size="icon" aria-label={t("moveDown")} disabled={pending || i === items.length - 1} onClick={() => move(i, 1)}>
                  <ArrowDown aria-hidden />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="text-danger"
                  aria-label={t("remove")}
                  disabled={locked || pending}
                  onClick={() => run(() => removeExamQuestionAction(examId, item.id))}
                >
                  <Trash2 aria-hidden />
                </Button>
              </div>
            </li>
          ))}
        </ol>
      )}

      {!locked ? (
        <section aria-labelledby="bank-title" className="flex flex-col gap-3 rounded-2xl border bg-surface/50 p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id="bank-title" className="font-semibold">
              {t("bank")}
            </h3>
            <Button asChild variant="outline" size="sm">
              <Link href={newQuestionHref}>
                <Plus aria-hidden />
                {t("newQuestion")}
              </Link>
            </Button>
          </div>
          {bank.length > 0 ? (
            <label className="relative">
              <span className="sr-only">{t("search")}</span>
              <Search aria-hidden className="pointer-events-none absolute top-1/2 size-4 -translate-y-1/2 text-muted-foreground ltr:left-3 rtl:right-3" />
              <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={t("search")} className="h-11 ps-9" />
            </label>
          ) : null}
          {available.length === 0 ? (
            <p className="text-sm text-muted-foreground">{bank.length === 0 ? t("bankEmpty") : t("bankNone")}</p>
          ) : (
            <ul className="flex max-h-[28rem] flex-col gap-2 overflow-y-auto">
              {available.map((b) => (
                <li key={b.id} className="flex items-start gap-2 rounded-xl border bg-card p-3">
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex flex-wrap gap-1">
                      <Badge>{ta(`types.${b.type}`)}</Badge>
                      {b.shared ? <Badge variant="success">{t("sharedBadge")}</Badge> : null}
                    </div>
                    <div className="line-clamp-2 text-sm">
                      <RichText source={b.prompt} />
                    </div>
                  </div>
                  <Button type="button" size="sm" variant="secondary" disabled={pending} onClick={() => run(() => addExamQuestionAction(examId, b.id, b.points), t("added"))}>
                    <Plus aria-hidden />
                    {t("add")}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}
    </div>
  );
}
