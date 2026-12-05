"use client";

import { useState, useTransition } from "react";
import { Building2, CreditCard, Lock, TicketPercent } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { previewPriceAction, startCheckoutAction, type BillingError } from "@/features/billing/actions";
import type { PaymentMethod } from "@/features/billing/schemas";
import { useRouter } from "@/i18n/navigation";
import { cn, formatNumber } from "@/lib/utils";

interface Props {
  purpose: "subscription" | "course";
  itemId: string;
  price: number;
  onlineAvailable: boolean;
  onlineMinimum: number;
}

export function CheckoutForm({ purpose, itemId, price, onlineAvailable, onlineMinimum }: Props) {
  const t = useTranslations("billing");
  const locale = useLocale();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [code, setCode] = useState("");
  const [applied, setApplied] = useState<{ code: string; discount: number; total: number } | null>(null);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [method, setMethod] = useState<PaymentMethod>("bank_transfer");
  const dzd = (v: number) => t("dzd", { amount: formatNumber(locale, v) });
  const total = applied?.total ?? price;
  const item = purpose === "subscription" ? { planId: itemId } : { courseId: itemId };
  const onlineAllowed = onlineAvailable && total >= onlineMinimum;
  const message = (e: BillingError) => t(`errors.${e}`);

  const applyCode = () => {
    const value = code.trim();
    setCodeError(null);
    if (!value) {
      setApplied(null);
      return;
    }
    start(async () => {
      const r = await previewPriceAction({ purpose, ...item, discountCode: value });
      if (r.ok) setApplied({ code: value, discount: r.discount, total: r.total });
      else {
        setApplied(null);
        setCodeError(message(r.error));
      }
    });
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const chosen = method !== "bank_transfer" && !onlineAllowed ? "bank_transfer" : method;
    start(async () => {
      const r = await startCheckoutAction({ purpose, ...item, discountCode: applied?.code ?? "", method: chosen });
      if (!r.ok) {
        setError(message(r.error));
        return;
      }
      if (r.redirectUrl) window.location.assign(r.redirectUrl);
      else router.push(`/dashboard/billing/payments/${r.paymentId}`);
    });
  };

  const methods: { id: PaymentMethod; label: string; hint: string; icon: React.ReactNode; disabled: boolean }[] = [
    { id: "bank_transfer", label: t("methods.bank_transfer"), hint: t("methodHints.bank_transfer"), icon: <Building2 aria-hidden className="size-5" />, disabled: false },
    { id: "edahabia", label: t("methods.edahabia"), hint: t("methodHints.edahabia"), icon: <CreditCard aria-hidden className="size-5" />, disabled: !onlineAllowed },
    { id: "cib", label: t("methods.cib"), hint: t("methodHints.cib"), icon: <CreditCard aria-hidden className="size-5" />, disabled: !onlineAllowed },
  ];

  return (
    <form onSubmit={submit} className="flex flex-col gap-5" noValidate>
      <div className="flex flex-col gap-2">
        <label htmlFor="discount-code" className="text-sm font-medium">
          {t("discountCode")}
        </label>
        <div className="flex gap-2">
          <Input
            id="discount-code"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                applyCode();
              }
            }}
            maxLength={32}
            dir="ltr"
            autoComplete="off"
            aria-invalid={codeError ? true : undefined}
            aria-describedby={codeError ? "discount-error" : undefined}
          />
          <Button type="button" variant="outline" onClick={applyCode} disabled={pending}>
            <TicketPercent aria-hidden />
            {t("applyCode")}
          </Button>
        </div>
        {codeError ? (
          <p id="discount-error" className="text-sm text-danger">
            {codeError}
          </p>
        ) : null}
      </div>

      <dl className="grid gap-2 rounded-xl border bg-surface p-4 text-sm" aria-live="polite">
        <div className="flex justify-between gap-2">
          <dt className="text-muted-foreground">{t("price")}</dt>
          <dd>{dzd(price)}</dd>
        </div>
        {applied && applied.discount > 0 ? (
          <div className="flex justify-between gap-2 text-success">
            <dt>{t("discountApplied", { code: applied.code })}</dt>
            <dd>−{dzd(applied.discount)}</dd>
          </div>
        ) : null}
        <div className="flex justify-between gap-2 border-t pt-2 text-base font-bold">
          <dt>{t("total")}</dt>
          <dd data-testid="checkout-total">{dzd(total)}</dd>
        </div>
      </dl>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">{t("method")}</legend>
        {methods.map((m) => (
          <label
            key={m.id}
            className={cn(
              "flex cursor-pointer items-start gap-3 rounded-xl border bg-card p-3 has-[:checked]:border-primary has-[:checked]:ring-1 has-[:checked]:ring-primary",
              m.disabled && "cursor-not-allowed opacity-60",
            )}
          >
            <input type="radio" name="method" value={m.id} checked={method === m.id} disabled={m.disabled} onChange={() => setMethod(m.id)} className="mt-1 size-4 accent-primary" />
            <span className="text-primary">{m.icon}</span>
            <span className="flex flex-col">
              <span className="font-medium">{m.label}</span>
              <span className="text-xs text-muted-foreground">{m.hint}</span>
            </span>
          </label>
        ))}
        {!onlineAvailable ? <p className="text-xs text-muted-foreground">{t("onlineSoon")}</p> : null}
        {onlineAvailable && !onlineAllowed ? <p className="text-xs text-muted-foreground">{t("errors.online_minimum")}</p> : null}
      </fieldset>

      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? <Spinner /> : <Lock aria-hidden />}
        {method === "bank_transfer" ? t("continueTransfer") : t("payOnline", { amount: dzd(total) })}
      </Button>
    </form>
  );
}
