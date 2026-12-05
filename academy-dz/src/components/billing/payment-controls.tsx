"use client";

import { useRef, useState, useTransition } from "react";
import { Paperclip, Printer, Upload, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { attachReceiptAction, cancelPaymentAction } from "@/features/billing/actions";
import { RECEIPT_MAX_BYTES, RECEIPT_TYPES, receiptPath } from "@/features/billing/schemas";
import { useRouter } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/client";

/** Uploads the transfer receipt to the payer's own folder, then attaches it to the payment. */
export function ReceiptUpload({ paymentId, userId, replacing }: { paymentId: string; userId: string; replacing: boolean }) {
  const t = useTranslations("billing");
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const pick = (f: File | null) => {
    setError(null);
    if (f && !RECEIPT_TYPES.includes(f.type as (typeof RECEIPT_TYPES)[number])) {
      setError(t("receipt.badType"));
      setFile(null);
      return;
    }
    if (f && f.size > RECEIPT_MAX_BYTES) {
      setError(t("receipt.tooLarge"));
      setFile(null);
      return;
    }
    setFile(f);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError(t("receipt.required"));
      return;
    }
    start(async () => {
      const path = receiptPath(userId, paymentId, file.name, Date.now());
      const { error: upErr } = await createClient().storage.from("payment-receipts").upload(path, file, { contentType: file.type, upsert: false });
      if (upErr) {
        setError(t("receipt.uploadFailed"));
        return;
      }
      const r = await attachReceiptAction(paymentId, path, note);
      if (!r.ok) {
        setError(t(`errors.${r.error}`));
        return;
      }
      toast.success(t("receipt.sent"));
      setFile(null);
      if (input.current) input.current.value = "";
      router.refresh();
    });
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
      <div className="flex flex-col gap-1.5">
        <span id="receipt-label" className="text-sm font-medium">
          {replacing ? t("receipt.replace") : t("receipt.label")}
        </span>
        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={input}
            id="receipt-file"
            type="file"
            accept={RECEIPT_TYPES.join(",")}
            onChange={(e) => pick(e.target.files?.[0] ?? null)}
            aria-labelledby="receipt-label"
            aria-describedby="receipt-hint"
            className="peer sr-only"
          />
          <label
            htmlFor="receipt-file"
            className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-xl border border-input bg-card px-4 text-[15px] font-medium hover:bg-surface peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--ring)]"
          >
            <Paperclip aria-hidden className="size-4" />
            {t("receipt.choose")}
          </label>
          <span className="min-w-0 truncate text-sm text-muted-foreground" aria-live="polite">
            {file ? file.name : t("receipt.noFile")}
          </span>
        </div>
        <p id="receipt-hint" className="text-xs text-muted-foreground">
          {t("receipt.hint")}
        </p>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="receipt-note" className="text-sm font-medium">
          {t("receipt.note")} <span className="font-normal text-muted-foreground">({t("optional")})</span>
        </label>
        <Textarea id="receipt-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} rows={2} placeholder={t("receipt.notePlaceholder")} />
      </div>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <div>
        <Button type="submit" disabled={pending}>
          {pending ? <Spinner /> : <Upload aria-hidden />}
          {t("receipt.send")}
        </Button>
      </div>
    </form>
  );
}

export function CancelPaymentButton({ paymentId }: { paymentId: string }) {
  const t = useTranslations("billing");
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() => {
        if (!window.confirm(t("confirmCancel"))) return;
        start(async () => {
          const r = await cancelPaymentAction(paymentId);
          if (r.ok) toast.success(t("cancelled"));
          else toast.error(t(`errors.${r.error}`));
          router.refresh();
        });
      }}
    >
      {pending ? <Spinner /> : <X aria-hidden />}
      {t("cancel")}
    </Button>
  );
}

export function PrintButton() {
  const t = useTranslations("billing");
  return (
    <Button variant="outline" onClick={() => window.print()} className="print:hidden">
      <Printer aria-hidden />
      {t("invoice.print")}
    </Button>
  );
}

export function RefreshButton({ label }: { label: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button variant="outline" size="sm" disabled={pending} onClick={() => start(() => router.refresh())}>
      {pending ? <Spinner /> : null}
      {label}
    </Button>
  );
}
