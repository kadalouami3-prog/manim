"use client";

import { useActionState, useEffect, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { saveApplicationAction, startApplicationAction } from "@/features/teachers/actions";
import { useRouter } from "@/i18n/navigation";
import type { SubjectRow } from "@/lib/data/public";
import { localized } from "@/lib/utils";

export function ApplicationForm({
  subjects,
  initial,
}: {
  subjects: SubjectRow[];
  initial: { subjectIds: string[]; yearsExperience: number | null; qualifications: string | null; motivation: string | null };
}) {
  const t = useTranslations();
  const locale = useLocale();
  const [state, action, pending] = useActionState(saveApplicationAction, null);

  useEffect(() => {
    if (!state) return;
    if (state.ok) toast.success(t("dashboard.pending.saved"));
    else toast.error(t("dashboard.pending.error"));
  }, [state, t]);

  const fieldError = (key: string) => {
    const code = state && !state.ok ? state.fieldErrors?.[key] : undefined;
    return code ? t(`validation.${code}`) : null;
  };

  return (
    <form action={action} className="flex flex-col gap-4">
      <fieldset>
        <legend className="mb-1.5 text-sm font-semibold">{t("dashboard.pending.subjects")}</legend>
        <div className="flex flex-wrap gap-2">
          {subjects.map((s) => (
            <label key={s.id} className="flex cursor-pointer items-center gap-2 rounded-xl border bg-card px-3 py-2.5 has-[:checked]:border-primary has-[:checked]:bg-ink-50 dark:has-[:checked]:bg-ink-900/60">
              <input type="checkbox" name="subjectIds" value={s.id} defaultChecked={initial.subjectIds.includes(s.id)} className="size-4 accent-primary" />
              {localized(s, "name", locale)}
            </label>
          ))}
        </div>
      </fieldset>
      <Field id="yearsExperience" label={t("dashboard.pending.experience")} error={fieldError("yearsExperience")}>
        {(p) => (
          <Input {...p} name="yearsExperience" type="number" inputMode="numeric" min={0} max={60} defaultValue={initial.yearsExperience ?? ""} className="max-w-40" />
        )}
      </Field>
      <Field id="qualifications" label={t("dashboard.pending.qualifications")} error={fieldError("qualifications")}>
        {(p) => <Textarea {...p} name="qualifications" maxLength={3000} defaultValue={initial.qualifications ?? ""} />}
      </Field>
      <Field id="motivation" label={t("dashboard.pending.motivation")} error={fieldError("motivation")}>
        {(p) => <Textarea {...p} name="motivation" maxLength={3000} defaultValue={initial.motivation ?? ""} />}
      </Field>
      <Button type="submit" disabled={pending} className="self-start">
        {pending ? <Spinner /> : null}
        {t("dashboard.pending.submit")}
      </Button>
    </form>
  );
}

export function StartApplicationButton({ label }: { label: string }) {
  const t = useTranslations("dashboard.pending");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await startApplicationAction();
          if (result.ok) {
            toast.success(t("submitted"));
            router.refresh();
          } else {
            toast.error(t("error"));
          }
        })
      }
    >
      {pending ? <Spinner /> : null}
      {label}
    </Button>
  );
}
