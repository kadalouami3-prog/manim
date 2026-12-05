"use client";

import { useTransition } from "react";
import { PlayCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { startExamAction } from "@/features/assessments/exam-actions";

export function StartExamButton({ examId, resume }: { examId: string; resume: boolean }) {
  const t = useTranslations("practice.exam");
  const [pending, startTransition] = useTransition();
  return (
    <Button
      type="button"
      size="lg"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await startExamAction(examId);
          if (result && !result.ok) {
            const known = ["exam_not_open", "exam_closed", "no_attempts_left", "exam_empty", "denied"];
            toast.error(known.includes(result.error) ? t(`errors.${result.error}`) : t("errors.error"));
          }
        })
      }
    >
      {pending ? <Spinner /> : <PlayCircle aria-hidden />}
      {resume ? t("resume") : t("start")}
    </Button>
  );
}
