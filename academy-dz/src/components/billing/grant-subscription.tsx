"use client";

import { useState, useTransition } from "react";
import { Gift, XCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, NativeSelect } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { grantSubscriptionAction, revokeSubscriptionAction } from "@/features/billing/admin-actions";
import { useRouter } from "@/i18n/navigation";

export function GrantSubscriptionForm({ userId, plans }: { userId: string; plans: { id: string; name: string; days: number }[] }) {
  const t = useTranslations("adminSubscriptions");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [planId, setPlanId] = useState(plans[0]?.id ?? "");
  const [days, setDays] = useState("");
  const [error, setError] = useState<string | null>(null);
  if (!plans.length) return <p className="text-sm text-muted-foreground">{t("noPlans")}</p>;
  const plan = plans.find((p) => p.id === planId);

  return (
    <form
      className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_8rem_auto] sm:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          const r = await grantSubscriptionAction(userId, planId, days === "" ? null : Number(days));
          if (r.ok) {
            toast.success(t("granted"));
            setDays("");
            router.refresh();
          } else setError(r.field === "days" ? t("daysInvalid") : t("error"));
        });
      }}
    >
      <Field id="grant-plan" label={t("plan")}>
        {(a) => (
          <NativeSelect {...a} value={planId} onChange={(e) => setPlanId(e.target.value)}>
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </NativeSelect>
        )}
      </Field>
      <Field id="grant-days" label={t("days")} error={error}>
        {(a) => <Input {...a} type="number" min={1} max={400} value={days} placeholder={String(plan?.days ?? "")} onChange={(e) => setDays(e.target.value)} dir="ltr" />}
      </Field>
      <Button type="submit" disabled={pending}>
        {pending ? <Spinner /> : <Gift aria-hidden />}
        {t("grant")}
      </Button>
    </form>
  );
}

export function RevokeSubscriptionButton({ id, name }: { id: string; name: string }) {
  const t = useTranslations("adminSubscriptions");
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={pending}
      aria-label={t("revokeNamed", { name })}
      onClick={() => {
        if (!window.confirm(t("confirmRevoke"))) return;
        start(async () => {
          const r = await revokeSubscriptionAction(id);
          if (r.ok) toast.success(t("revoked"));
          else toast.error(t("error"));
          router.refresh();
        });
      }}
    >
      {pending ? <Spinner /> : <XCircle aria-hidden />}
      {t("revoke")}
    </Button>
  );
}
