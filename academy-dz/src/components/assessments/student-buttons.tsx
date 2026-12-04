"use client";

import { useState, useTransition } from "react";
import { CheckCircle2, HelpCircle, Lightbulb, PlayCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { exerciseProgressAction, startAttemptAction } from "@/features/assessments/student-actions";
import { useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

export function StartExamButton({ examId, resume }: { examId: string; resume: boolean }) {
  const t = useTranslations("examIntro");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      size="lg"
      className="w-full"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await startAttemptAction(examId);
          if (result.ok) {
            router.push(`/dashboard/student/attempts/${result.attemptId}`);
            return;
          }
          const message =
            result.error === "exam_not_open"
              ? t("notOpen")
              : result.error === "no_attempts_left"
                ? t("noAttemptsLeft")
                : result.error === "exam_empty"
                  ? t("empty")
                  : result.error === "denied"
                    ? t("locked")
                    : t("startError");
          toast.error(message);
          router.refresh();
        })
      }
    >
      {pending ? <Spinner /> : <PlayCircle aria-hidden />}
      {resume ? t("resume") : t("start")}
    </Button>
  );
}

type Status = "attempted" | "solved" | "needs_help" | null;

/** "I tried it" (unlocks after-attempt solutions), then solved / need help. */
export function ExerciseProgress({ exerciseId, status, hasSolution }: { exerciseId: string; status: Status; hasSolution: boolean }) {
  const t = useTranslations("exercises.student");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [current, setCurrent] = useState<Status>(status);

  function mark(next: Exclude<Status, null>) {
    startTransition(async () => {
      const result = await exerciseProgressAction(exerciseId, next);
      if (result.ok) {
        setCurrent(next === "attempted" && current ? current : next);
        toast.success(t("saved"));
        router.refresh();
      } else toast.error(t("error"));
    });
  }

  if (!current) {
    return (
      <Button size="lg" disabled={pending} onClick={() => mark("attempted")}>
        {pending ? <Spinner /> : <Lightbulb aria-hidden />}
        {hasSolution ? t("tried") : t("triedNoSolution")}
      </Button>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-sm text-muted-foreground">{t("howDidItGo")}</span>
      <Button variant={current === "solved" ? "primary" : "outline"} disabled={pending} onClick={() => mark("solved")} aria-pressed={current === "solved"}>
        <CheckCircle2 aria-hidden />
        {t("solved")}
      </Button>
      <Button
        variant="outline"
        className={cn(current === "needs_help" && "border-warning bg-warning-soft text-warning")}
        disabled={pending}
        onClick={() => mark("needs_help")}
        aria-pressed={current === "needs_help"}
      >
        <HelpCircle aria-hidden />
        {t("needHelp")}
      </Button>
    </div>
  );
}
