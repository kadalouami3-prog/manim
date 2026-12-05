"use client";

import { useState, useTransition } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, NativeSelect } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { createDiscountAction, deleteDiscountAction, setDiscountActiveAction } from "@/features/billing/admin-actions";
import { useRouter } from "@/i18n/navigation";

const EMPTY = {
  code: "",
  description: "",
  discountType: "percent" as "percent" | "fixed",
  value: "",
  appliesTo: "all" as "all" | "subscription" | "course",
  planId: "",
  maxRedemptions: "",
  perUserLimit: "1",
  validFrom: "",
  validUntil: "",
};

export function DiscountForm({ plans }: { plans: { id: string; name: string }[] }) {
  const t = useTranslations("adminDiscounts");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = (k: keyof typeof EMPTY) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const r = await createDiscountAction({
        ...form,
        value: form.value === "" ? 0 : Number(form.value),
        maxRedemptions: form.maxRedemptions === "" ? null : Number(form.maxRedemptions),
        perUserLimit: Number(form.perUserLimit || 1),
        planId: form.appliesTo === "course" ? "" : form.planId,
      });
      if (r.ok) {
        toast.success(t("created"));
        setErrors({});
        setForm(EMPTY);
        router.refresh();
      } else if (r.error === "duplicate") setErrors({ code: t("errors.duplicate") });
      else if (r.error === "invalid" && r.field) {
        const key = r.message === "percent" ? "percent" : r.message === "order" ? "order" : r.field === "code" ? "code" : "invalid";
        setErrors({ [r.field]: t(`errors.${key}`) });
      } else toast.error(t("errors.save"));
    });
  };

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
      <Field id="dc-code" label={t("fields.code")} hint={t("codeHint")} error={errors.code}>
        {(a) => <Input {...a} value={form.code} onChange={(e) => setForm((f) => ({ ...f, code: e.target.value.toUpperCase() }))} maxLength={32} dir="ltr" required />}
      </Field>
      <Field id="dc-description" label={t("fields.description")} optionalLabel={t("optional")}>
        {(a) => <Input {...a} value={form.description} onChange={set("description")} maxLength={500} />}
      </Field>
      <Field id="dc-type" label={t("fields.type")}>
        {(a) => (
          <NativeSelect {...a} value={form.discountType} onChange={set("discountType")}>
            <option value="percent">{t("types.percent")}</option>
            <option value="fixed">{t("types.fixed")}</option>
          </NativeSelect>
        )}
      </Field>
      <Field id="dc-value" label={form.discountType === "percent" ? t("fields.valuePercent") : t("fields.valueFixed")} error={errors.value}>
        {(a) => <Input {...a} type="number" min={1} max={form.discountType === "percent" ? 100 : 1000000} value={form.value} onChange={set("value")} dir="ltr" required />}
      </Field>
      <Field id="dc-applies" label={t("fields.appliesTo")}>
        {(a) => (
          <NativeSelect {...a} value={form.appliesTo} onChange={set("appliesTo")}>
            <option value="all">{t("applies.all")}</option>
            <option value="subscription">{t("applies.subscription")}</option>
            <option value="course">{t("applies.course")}</option>
          </NativeSelect>
        )}
      </Field>
      <Field id="dc-plan" label={t("fields.plan")} error={errors.planId}>
        {(a) => (
          <NativeSelect {...a} value={form.appliesTo === "course" ? "" : form.planId} onChange={set("planId")} disabled={form.appliesTo === "course"}>
            <option value="">{t("anyPlan")}</option>
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </NativeSelect>
        )}
      </Field>
      <Field id="dc-max" label={t("fields.maxRedemptions")} optionalLabel={t("optional")} error={errors.maxRedemptions}>
        {(a) => <Input {...a} type="number" min={1} value={form.maxRedemptions} onChange={set("maxRedemptions")} dir="ltr" />}
      </Field>
      <Field id="dc-per-user" label={t("fields.perUserLimit")} error={errors.perUserLimit}>
        {(a) => <Input {...a} type="number" min={1} max={100} value={form.perUserLimit} onChange={set("perUserLimit")} dir="ltr" />}
      </Field>
      <Field id="dc-from" label={t("fields.validFrom")} optionalLabel={t("optional")} error={errors.validFrom}>
        {(a) => <Input {...a} type="datetime-local" value={form.validFrom} onChange={set("validFrom")} dir="ltr" />}
      </Field>
      <Field id="dc-until" label={t("fields.validUntil")} optionalLabel={t("optional")} error={errors.validUntil}>
        {(a) => <Input {...a} type="datetime-local" value={form.validUntil} onChange={set("validUntil")} dir="ltr" />}
      </Field>
      <div className="sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? <Spinner /> : <Plus aria-hidden />}
          {t("create")}
        </Button>
      </div>
    </form>
  );
}

export function DiscountRowActions({ id, active, code }: { id: string; active: boolean; code: string }) {
  const t = useTranslations("adminDiscounts");
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok: boolean }>) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) toast.error(t("errors.save"));
      router.refresh();
    });
  return (
    <div className="flex items-center gap-2">
      <label className="inline-flex items-center gap-2 text-sm">
        <input type="checkbox" checked={active} disabled={pending} onChange={(e) => run(() => setDiscountActiveAction(id, e.target.checked))} className="size-4 accent-primary" />
        {t("active")}
      </label>
      <Button
        variant="ghost"
        size="icon"
        disabled={pending}
        aria-label={t("delete", { code })}
        title={t("delete", { code })}
        onClick={() => {
          if (window.confirm(t("confirmDelete"))) run(() => deleteDiscountAction(id));
        }}
      >
        <Trash2 aria-hidden />
      </Button>
    </div>
  );
}
