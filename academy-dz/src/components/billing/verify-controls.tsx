"use client";

import { useState, useTransition } from "react";
import { Check, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { verifyPaymentAction } from "@/features/billing/admin-actions";
import { useRouter } from "@/i18n/navigation";

export function VerifyControls({ paymentId, label }: { paymentId: string; label: string }) {
  const t = useTranslations("adminPayments");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const run = (approve: boolean) => {
    setError(null);
    if (!approve && note.trim().length < 3) {
      setError(t("reasonRequired"));
      return;
    }
    if (approve && !window.confirm(t("confirmApprove", { label }))) return;
    start(async () => {
      const r = await verifyPaymentAction(paymentId, approve, approve ? "" : note);
      if (r.ok) {
        toast.success(approve ? t("approved") : t("rejected"));
        router.refresh();
      } else if (r.error === "processed") {
        toast.error(t("alreadyProcessed"));
        router.refresh();
      } else toast.error(t("error"));
    });
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={pending} onClick={() => run(true)} aria-label={t("approveFor", { label })}>
          {pending ? <Spinner /> : <Check aria-hidden />}
          {t("approve")}
        </Button>
        <Button size="sm" variant="outline" disabled={pending} onClick={() => setRejecting((v) => !v)} aria-expanded={rejecting} aria-label={t("rejectFor", { label })}>
          <X aria-hidden />
          {t("reject")}
        </Button>
      </div>
      {rejecting ? (
        <div className="flex flex-col gap-2">
          <label htmlFor={`reason-${paymentId}`} className="text-sm font-medium">
            {t("reason")}
          </label>
          <Textarea id={`reason-${paymentId}`} rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("reasonPlaceholder")} />
          {error ? (
            <p role="alert" className="text-sm text-danger">
              {error}
            </p>
          ) : null}
          <div>
            <Button size="sm" variant="danger" disabled={pending} onClick={() => run(false)}>
              {t("confirmReject")}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
