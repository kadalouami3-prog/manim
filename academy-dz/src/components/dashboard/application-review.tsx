"use client";

import { useState, useTransition } from "react";
import { Check, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { reviewApplicationAction } from "@/features/teachers/actions";
import { useRouter } from "@/i18n/navigation";

export function ApplicationReview({ applicationId }: { applicationId: string }) {
  const t = useTranslations("dashboard.applications");
  const router = useRouter();
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();
  const [choice, setChoice] = useState<boolean | null>(null);

  function review(approve: boolean) {
    setChoice(approve);
    startTransition(async () => {
      const result = await reviewApplicationAction({ applicationId, approve, note });
      if (result.ok) {
        toast.success(approve ? t("approved") : t("rejected"));
        router.refresh();
      } else {
        toast.error(t("error"));
      }
    });
  }

  const id = `note-${applicationId}`;
  return (
    <div className="flex flex-col gap-3">
      <label htmlFor={id} className="text-sm font-semibold">
        {t("note")}
      </label>
      <Textarea id={id} value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} className="min-h-20" />
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => review(true)} disabled={pending}>
          {pending && choice === true ? <Spinner /> : <Check aria-hidden />}
          {t("approve")}
        </Button>
        <Button variant="outline" onClick={() => review(false)} disabled={pending} className="text-danger">
          {pending && choice === false ? <Spinner /> : <X aria-hidden />}
          {t("reject")}
        </Button>
      </div>
    </div>
  );
}
