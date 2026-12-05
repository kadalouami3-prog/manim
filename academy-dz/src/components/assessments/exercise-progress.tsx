"use client";

import { useTransition } from "react";
import { CheckCircle2, Eye, HelpCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { markExerciseAction } from "@/features/assessments/exercise-actions";
import { useRouter } from "@/i18n/navigation";

/** Student self-assessment buttons on an exercise page. */
export function ExerciseProgressButtons({
  exerciseId,
  status,
  solutionLocked,
}: {
  exerciseId: string;
  status: "attempted" | "solved" | "needs_help" | null;
  solutionLocked: boolean;
}) {
  const t = useTranslations("practice.exercise");
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function mark(next: "attempted" | "solved" | "needs_help") {
    startTransition(async () => {
      const result = await markExerciseAction(exerciseId, next);
      if (result.ok) {
        toast.success(t(`marked.${next}`));
        router.refresh();
      } else toast.error(t("error"));
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {status !== "solved" ? (
          <Button type="button" disabled={pending} onClick={() => mark("solved")}>
            {pending ? <Spinner /> : <CheckCircle2 aria-hidden />}
            {t("solved")}
          </Button>
        ) : (
          <p className="flex items-center gap-2 font-medium text-success">
            <CheckCircle2 aria-hidden className="size-5" />
            {t("solvedLabel")}
          </p>
        )}
        {solutionLocked && !status ? (
          <Button type="button" variant="outline" disabled={pending} onClick={() => mark("attempted")}>
            <Eye aria-hidden />
            {t("showSolution")}
          </Button>
        ) : null}
        {status !== "needs_help" && status !== "solved" ? (
          <Button type="button" variant="ghost" disabled={pending} onClick={() => mark("needs_help")}>
            <HelpCircle aria-hidden />
            {t("needHelp")}
          </Button>
        ) : null}
      </div>
      {status === "needs_help" ? <p className="text-sm text-muted-foreground">{t("needsHelpNote")}</p> : null}
      {solutionLocked && !status ? <p className="text-sm text-muted-foreground">{t("attemptFirst")}</p> : null}
    </div>
  );
}
