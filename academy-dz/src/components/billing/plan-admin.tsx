"use client";

import { useState, useTransition } from "react";
import { Save, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { deletePlanAction, savePlanAction, setPlanActiveAction } from "@/features/billing/admin-actions";
import { BILLING_INTERVALS } from "@/features/billing/schemas";
import { useRouter } from "@/i18n/navigation";

export interface PlanFormValues {
  id: string;
  code: string;
  nameAr: string;
  nameFr: string;
  nameEn: string;
  descriptionAr: string;
  descriptionFr: string;
  descriptionEn: string;
  billingInterval: (typeof BILLING_INTERVALS)[number];
  durationDays: string;
  priceDzd: string;
  scope: string;
  sortOrder: string;
  isActive: boolean;
}

export const EMPTY_PLAN: PlanFormValues = {
  id: "",
  code: "",
  nameAr: "",
  nameFr: "",
  nameEn: "",
  descriptionAr: "",
  descriptionFr: "",
  descriptionEn: "",
  billingInterval: "month",
  durationDays: "30",
  priceDzd: "",
  scope: "all",
  sortOrder: "0",
  isActive: true,
};

const DAYS = { month: 30, quarter: 90, year: 365 } as const;

export function PlanForm({ initial, levels }: { initial: PlanFormValues; levels: { id: string; name: string }[] }) {
  const t = useTranslations("adminPlans");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const p = form.id ? `plan-${form.id.slice(0, 8)}` : "plan-new";
  const set = (k: keyof PlanFormValues) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    start(async () => {
      const r = await savePlanAction({
        ...form,
        durationDays: Number(form.durationDays),
        priceDzd: form.priceDzd === "" ? -1 : Number(form.priceDzd),
        sortOrder: Number(form.sortOrder || 0),
      });
      if (r.ok) {
        toast.success(form.id ? t("saved") : t("created"));
        setErrors({});
        if (!form.id) setForm(EMPTY_PLAN);
        router.refresh();
      } else if (r.error === "duplicate") setErrors({ code: t("errors.duplicate") });
      else if (r.error === "invalid" && r.field) setErrors({ [r.field]: t(r.field === "code" ? "errors.code" : "errors.invalid") });
      else toast.error(t("errors.save"));
    });
  };

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
      <Field id={`${p}-name-ar`} label={t("fields.nameAr")} error={errors.nameAr}>
        {(a) => <Input {...a} value={form.nameAr} onChange={set("nameAr")} maxLength={120} required />}
      </Field>
      <Field id={`${p}-code`} label={t("fields.code")} hint={t("codeHint")} error={errors.code}>
        {(a) => <Input {...a} value={form.code} onChange={set("code")} maxLength={40} dir="ltr" required />}
      </Field>
      <Field id={`${p}-name-fr`} label={t("fields.nameFr")} optionalLabel={t("optional")}>
        {(a) => <Input {...a} value={form.nameFr} onChange={set("nameFr")} maxLength={120} dir="ltr" />}
      </Field>
      <Field id={`${p}-name-en`} label={t("fields.nameEn")} optionalLabel={t("optional")}>
        {(a) => <Input {...a} value={form.nameEn} onChange={set("nameEn")} maxLength={120} dir="ltr" />}
      </Field>
      <Field id={`${p}-desc-ar`} label={t("fields.descriptionAr")} optionalLabel={t("optional")} className="sm:col-span-2">
        {(a) => <Textarea {...a} value={form.descriptionAr} onChange={set("descriptionAr")} maxLength={2000} rows={2} />}
      </Field>
      <Field id={`${p}-interval`} label={t("fields.interval")}>
        {(a) => (
          <NativeSelect
            {...a}
            value={form.billingInterval}
            onChange={(e) => {
              const v = e.target.value as PlanFormValues["billingInterval"];
              setForm((f) => ({ ...f, billingInterval: v, durationDays: String(DAYS[v]) }));
            }}
          >
            {BILLING_INTERVALS.map((i) => (
              <option key={i} value={i}>
                {t(`intervals.${i}`)}
              </option>
            ))}
          </NativeSelect>
        )}
      </Field>
      <Field id={`${p}-days`} label={t("fields.durationDays")} error={errors.durationDays}>
        {(a) => <Input {...a} type="number" min={1} max={400} value={form.durationDays} onChange={set("durationDays")} dir="ltr" />}
      </Field>
      <Field id={`${p}-price`} label={t("fields.price")} error={errors.priceDzd}>
        {(a) => <Input {...a} type="number" min={0} max={1000000} value={form.priceDzd} onChange={set("priceDzd")} dir="ltr" required />}
      </Field>
      <Field id={`${p}-scope`} label={t("fields.scope")}>
        {(a) => (
          <NativeSelect {...a} value={form.scope} onChange={set("scope")}>
            <option value="all">{t("scopes.all")}</option>
            <option value="cycle:middle">{t("scopes.middle")}</option>
            <option value="cycle:secondary">{t("scopes.secondary")}</option>
            {levels.map((l) => (
              <option key={l.id} value={`level:${l.id}`}>
                {l.name}
              </option>
            ))}
          </NativeSelect>
        )}
      </Field>
      <Field id={`${p}-sort`} label={t("fields.sortOrder")}>
        {(a) => <Input {...a} type="number" value={form.sortOrder} onChange={set("sortOrder")} dir="ltr" />}
      </Field>
      <label className="flex items-center gap-2 self-end pb-3 text-sm">
        <input type="checkbox" checked={form.isActive} onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))} className="size-4 accent-primary" />
        {t("fields.active")}
      </label>
      <div className="sm:col-span-2">
        <Button type="submit" disabled={pending}>
          {pending ? <Spinner /> : <Save aria-hidden />}
          {form.id ? t("save") : t("create")}
        </Button>
      </div>
    </form>
  );
}

export function PlanRowActions({ id, active, name }: { id: string; active: boolean; name: string }) {
  const t = useTranslations("adminPlans");
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <div className="flex items-center gap-2">
      <label className="inline-flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={active}
          disabled={pending}
          onChange={(e) =>
            start(async () => {
              const r = await setPlanActiveAction(id, e.target.checked);
              if (!r.ok) toast.error(t("errors.save"));
              router.refresh();
            })
          }
          className="size-4 accent-primary"
        />
        {t("fields.active")}
      </label>
      <Button
        variant="ghost"
        size="icon"
        disabled={pending}
        aria-label={t("delete", { name })}
        title={t("delete", { name })}
        onClick={() => {
          if (!window.confirm(t("confirmDelete"))) return;
          start(async () => {
            const r = await deletePlanAction(id);
            if (r.ok) toast.success(t("deleted"));
            else toast.error(r.error === "in_use" ? t("errors.inUse") : t("errors.save"));
            router.refresh();
          });
        }}
      >
        <Trash2 aria-hidden />
      </Button>
    </div>
  );
}
