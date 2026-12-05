"use client";

import { useState, useTransition } from "react";
import { Megaphone, RefreshCw, TimerOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { closeExpiredAttemptsAction, gradeAnswerAction, publishResultsAction, regradeExamAction } from "@/features/assessments/exam-actions";
import { parseDecimal } from "@/features/assessments/schemas";
import { useRouter } from "@/i18n/navigation";

/** Points + feedback for one answer (written answers, or overriding an automatic grade). */
export function GradeForm({
  answerId,
  max,
  points,
  feedback,
  index,
}: {
  answerId: string;
  max: number;
  points: number | null;
  feedback: string | null;
  index: number;
}) {
  const t = useTranslations("assess.grading");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [value, setValue] = useState(points === null ? "" : String(points));
  const [note, setNote] = useState(feedback ?? "");

  function save() {
    const n = parseDecimal(value);
    if (n === null || Number.isNaN(n) || n < 0 || n > max) {
      toast.error(t("invalidPoints", { max }));
      return;
    }
    startTransition(async () => {
      const result = await gradeAnswerAction(answerId, n, note);
      if (result.ok) {
        toast.success(t("saved"));
        router.refresh();
      } else toast.error(result.error === "invalid_points" ? t("invalidPoints", { max }) : t("error"));
    });
  }

  return (
    <div className="mt-4 flex flex-col gap-2 rounded-xl border border-dashed bg-surface/50 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={`points-${answerId}`} className="text-sm font-semibold">
          {t("points", { n: index + 1 })}
        </label>
        <Input
          id={`points-${answerId}`}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          inputMode="decimal"
          dir="ltr"
          className="h-10 w-24 text-center"
        />
        <span className="text-sm text-muted-foreground" dir="ltr">
          / {max}
        </span>
        <div className="ms-auto flex gap-1">
          <Button type="button" size="sm" variant="ghost" onClick={() => setValue("0")}>
            0
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setValue(String(max))}>
            {t("full")}
          </Button>
        </div>
      </div>
      <Textarea
        aria-label={t("feedback", { n: index + 1 })}
        placeholder={t("feedbackPlaceholder")}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={5000}
        className="min-h-16"
        dir="auto"
      />
      <Button type="button" size="sm" className="self-start" disabled={pending} onClick={save}>
        {pending ? <Spinner /> : null}
        {t("save")}
      </Button>
    </div>
  );
}

export function ResultsTools({ examId, manualReview, published, pendingCount }: { examId: string; manualReview: boolean; published: boolean; pendingCount: number }) {
  const t = useTranslations("assess.results");
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<{ ok: true; count: number } | { ok: false; error: string }>, done: (count: number) => string) {
    startTransition(async () => {
      const result = await action();
      if (result.ok) {
        toast.success(done(result.count));
        router.refresh();
      } else toast.error(result.error === "grading_pending" ? t("gradingPending") : t("error"));
    });
  }

  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => run(() => closeExpiredAttemptsAction(examId), (n) => t("closed", { count: n }))}>
        <TimerOff aria-hidden />
        {t("closeExpired")}
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={pending}
        onClick={() => {
          if (window.confirm(t("regradeConfirm"))) run(() => regradeExamAction(examId), (n) => t("regraded", { count: n }));
        }}
      >
        <RefreshCw aria-hidden />
        {t("regrade")}
      </Button>
      {manualReview ? (
        <Button
          type="button"
          size="sm"
          disabled={pending || pendingCount > 0}
          title={pendingCount > 0 ? t("gradingPending") : undefined}
          onClick={() => run(() => publishResultsAction(examId), (n) => t("publishedToast", { count: n }))}
        >
          {pending ? <Spinner /> : <Megaphone aria-hidden />}
          {published ? t("republish") : t("publish")}
        </Button>
      ) : null}
    </div>
  );
}
