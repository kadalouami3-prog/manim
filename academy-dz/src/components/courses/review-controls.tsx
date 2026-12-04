"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { reviewCourseAction } from "@/features/courses/review-actions";
import { useRouter } from "@/i18n/navigation";

export function ReviewControls({ courseId }: { courseId: string }) {
  const t = useTranslations("reviews");
  const router = useRouter();
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();

  function decide(approve: boolean) {
    startTransition(async () => {
      const result = await reviewCourseAction({ courseId, approve, note });
      if (result.ok) {
        toast.success(approve ? t("approved") : t("rejected"));
        router.refresh();
      } else {
        toast.error(result.error === "noteRequired" ? t("noteRequired") : t("error"));
      }
    });
  }

  const id = `note-${courseId}`;
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-semibold">
        {t("note")}
      </label>
      <Textarea id={id} value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} className="min-h-20" aria-describedby={`${id}-hint`} />
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        {t("noteHint")}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => decide(true)} disabled={pending}>
          {pending ? <Spinner /> : null}
          {t("approve")}
        </Button>
        <Button variant="outline" className="text-danger" onClick={() => decide(false)} disabled={pending}>
          {t("reject")}
        </Button>
      </div>
    </div>
  );
}
