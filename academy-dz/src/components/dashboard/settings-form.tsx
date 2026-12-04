"use client";

import { useActionState, useEffect } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { saveSettingsAction } from "@/features/admin/actions";
import { useRouter } from "@/i18n/navigation";

export interface SettingsInitial {
  registrationOpen: boolean;
  teacherApplicationsOpen: boolean;
  requireReview: boolean;
  supportEmail: string;
  bankInstructions: string;
}

function Toggle({ name, label, hint, defaultChecked }: { name: string; label: string; hint?: string; defaultChecked: boolean }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 py-3">
      <span className="flex flex-col">
        <span className="font-medium">{label}</span>
        {hint ? <span className="text-sm text-muted-foreground">{hint}</span> : null}
      </span>
      <input type="checkbox" name={name} defaultChecked={defaultChecked} className="mt-1 size-5 shrink-0 accent-[var(--primary)]" />
    </label>
  );
}

export function SettingsForm({ initial }: { initial: SettingsInitial }) {
  const t = useTranslations("admin.settings");
  const tv = useTranslations("validation");
  const tc = useTranslations("common");
  const router = useRouter();
  const [state, action, pending] = useActionState(saveSettingsAction, null);

  useEffect(() => {
    if (!state) return;
    if (state.ok) {
      toast.success(t("saved"));
      router.refresh();
    } else if (state.error !== "invalid") {
      toast.error(t("error"));
    }
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  const invalid = state && !state.ok && state.error === "invalid" ? state.field : undefined;

  return (
    <form action={action} className="flex flex-col gap-4">
      <Card>
        <CardContent className="divide-y pt-2">
          <Toggle name="registrationOpen" label={t("registration")} hint={t("registrationHint")} defaultChecked={initial.registrationOpen} />
          <Toggle name="teacherApplicationsOpen" label={t("teacherApplications")} defaultChecked={initial.teacherApplicationsOpen} />
          <Toggle name="requireReview" label={t("requireReview")} hint={t("requireReviewHint")} defaultChecked={initial.requireReview} />
        </CardContent>
      </Card>
      <Card>
        <CardContent className="flex flex-col gap-4 pt-5">
          <Field id="supportEmail" label={t("supportEmail")} error={invalid === "supportEmail" ? tv("email") : null}>
            {(p) => <Input {...p} name="supportEmail" type="email" dir="ltr" defaultValue={initial.supportEmail} maxLength={200} />}
          </Field>
          <Field
            id="bankInstructions"
            label={t("bankInstructions")}
            hint={t("bankInstructionsHint")}
            error={invalid === "bankInstructions" ? tv("tooLong") : null}
          >
            {(p) => <Textarea {...p} name="bankInstructions" defaultValue={initial.bankInstructions} maxLength={2000} className="min-h-32" />}
          </Field>
        </CardContent>
      </Card>
      <Button type="submit" size="lg" disabled={pending} className="self-start">
        {pending ? <Spinner /> : null}
        {pending ? tc("saving") : tc("save")}
      </Button>
    </form>
  );
}
