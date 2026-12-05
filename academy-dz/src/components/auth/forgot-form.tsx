"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { mapAuthError, type AuthErrorCode } from "@/features/auth/errors";
import { fieldErrors, forgotSchema, type FieldErrors } from "@/features/auth/schemas";
import { Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/client";

export function ForgotForm() {
  const t = useTranslations();
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<AuthErrorCode | null>(null);
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = forgotSchema.safeParse(Object.fromEntries(new FormData(event.currentTarget)));
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setFormError(null);
    setPending(true);
    try {
      const { error } = await createClient().auth.resetPasswordForEmail(parsed.data.email, {
        redirectTo: `${window.location.origin}/auth/confirm?next=/reset-password`,
      });
      // Same answer whether or not the address exists (no account enumeration);
      // only throttling is reported.
      const code = error ? mapAuthError(error) : null;
      if (code === "rate_limited") setFormError(code);
      else setSent(true);
    } catch {
      setFormError("unknown");
    } finally {
      setPending(false);
    }
  }

  if (sent) {
    return (
      <div className="flex flex-col gap-4">
        <Alert variant="success">{t("auth.forgot.sent")}</Alert>
        <Button asChild variant="outline" size="lg">
          <Link href="/login">{t("auth.forgot.back")}</Link>
        </Button>
      </div>
    );
  }

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {formError ? <Alert variant="danger">{t(`auth.errors.${formError}`)}</Alert> : null}
      <Field id="email" label={t("auth.fields.email")} error={errors.email ? t(`validation.${errors.email}`) : null}>
        {(p) => <Input {...p} name="email" type="email" autoComplete="email" inputMode="email" dir="ltr" required />}
      </Field>
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? <Spinner /> : null}
        {t("auth.forgot.submit")}
      </Button>
      <Link href="/login" className="text-center text-sm font-medium text-primary hover:underline">
        {t("auth.forgot.back")}
      </Link>
    </form>
  );
}
