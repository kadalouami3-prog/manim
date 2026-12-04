"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { gradeAnswerAction, publishResultsAction } from "@/features/assessments/actions";
import { parseDecimal } from "@/features/assessments/schemas";
import { useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

/** Manual grading (or override of an automatic grade) of one answer. */
export function GradeForm({
  answerId,
  maxPoints,
  current,
  feedback,
  auto,
  needsGrading,
}: {
  answerId: string;
  maxPoints: number;
  current: number | null;
  feedback: string;
  auto: boolean;
  needsGrading: boolean;
}) {
  const t = useTranslations("grading");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [points, setPoints] = useState(current === null ? "" : String(current));
  const [note, setNote] = useState(feedback);
  const [open, setOpen] = useState(needsGrading);

  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <span>{auto ? t("auto") : t("manual")}</span>
        <Button type="button" variant="link" size="sm" onClick={() => setOpen(true)}>
          {t("change")}
        </Button>
      </div>
    );
  }

  function save() {
    const value = parseDecimal(points);
    if (value === null || value < 0 || value > maxPoints) {
      toast.error(t("invalid", { max: maxPoints }));
      return;
    }
    startTransition(async () => {
      const result = await gradeAnswerAction(answerId, value, note);
      if (result.ok) {
        toast.success(t("saved"));
        router.refresh();
      } else toast.error(result.error === "invalid_points" ? t("invalid", { max: maxPoints }) : t("error"));
    });
  }

  return (
    <div className={cn("flex flex-col gap-2 rounded-xl border p-3", needsGrading && "border-warning bg-warning-soft/40")}>
      <p className="text-sm font-semibold">{needsGrading ? t("pending") : t("override")}</p>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-sm">
          {t("points")}
          <Input value={points} onChange={(e) => setPoints(e.target.value)} inputMode="decimal" dir="ltr" className="h-10 w-24 text-center" />
          <span className="text-muted-foreground">/ {maxPoints}</span>
        </label>
        <Button type="button" variant="outline" size="sm" onClick={() => setPoints(String(maxPoints))}>
          {t("full")}
        </Button>
        <Button type="button" variant="outline" size="sm" onClick={() => setPoints("0")}>
          {t("zero")}
        </Button>
      </div>
      <label className="flex flex-col gap-1 text-sm">
        {t("feedback")}
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={5000} dir="auto" className="min-h-16" />
      </label>
      <Button type="button" size="sm" className="self-start" disabled={pending} onClick={save}>
        {pending ? <Spinner /> : null}
        {t("save")}
      </Button>
    </div>
  );
}

export function PublishResultsButton({ examId, publishedAt }: { examId: string; publishedAt: string | null }) {
  const t = useTranslations("results");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      variant={publishedAt ? "outline" : "primary"}
      disabled={pending}
      onClick={() => {
        if (!window.confirm(t("publishConfirm"))) return;
        startTransition(async () => {
          const result = await publishResultsAction(examId);
          if (result.ok) {
            toast.success(t("publishedToast", { count: result.notified }));
            router.refresh();
          } else toast.error(t("error"));
        });
      }}
    >
      {pending ? <Spinner /> : null}
      {publishedAt ? t("republish") : t("publish")}
    </Button>
  );
}
