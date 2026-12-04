"use client";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { PasswordInput } from "@/components/ui/password-input";
import { Spinner } from "@/components/ui/spinner";
import { mapAuthError, type AuthErrorCode } from "@/features/auth/errors";
import { fieldErrors, resetSchema, type FieldErrors } from "@/features/auth/schemas";
import { Link, useRouter } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/client";

export function ResetForm() {
  const t = useTranslations();
  const router = useRouter();
  const [hasSession, setHasSession] = useState<boolean | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<AuthErrorCode | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    createClient()
      .auth.getUser()
      .then(({ data }) => setHasSession(Boolean(data.user)))
      .catch(() => setHasSession(false));
  }, []);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = resetSchema.safeParse(Object.fromEntries(new FormData(event.currentTarget)));
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setFormError(null);
    setPending(true);
    try {
      const { error } = await createClient().auth.updateUser({ password: parsed.data.password });
      if (error) {
        setFormError(mapAuthError(error));
        return;
      }
      toast.success(t("auth.reset.success"));
      router.replace("/dashboard");
      router.refresh();
    } catch {
      setFormError("unknown");
    } finally {
      setPending(false);
    }
  }

  if (hasSession === false) {
    return (
      <div className="flex flex-col gap-4">
        <Alert variant="danger">{t("auth.errors.session_missing")}</Alert>
        <Button asChild variant="outline" size="lg">
          <Link href="/forgot-password">{t("auth.forgot.title")}</Link>
        </Button>
      </div>
    );
  }

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {formError ? <Alert variant="danger">{t(`auth.errors.${formError}`)}</Alert> : null}
      <Field
        id="password"
        label={t("auth.fields.newPassword")}
        hint={t("auth.fields.passwordHint")}
        error={errors.password ? t(`validation.${errors.password}`) : null}
      >
        {(p) => <PasswordInput {...p} name="password" autoComplete="new-password" required />}
      </Field>
      <Field
        id="confirm"
        label={t("auth.fields.confirmPassword")}
        error={errors.confirm ? t(`validation.${errors.confirm}`) : null}
      >
        {(p) => <PasswordInput {...p} name="confirm" autoComplete="new-password" required />}
      </Field>
      <Button type="submit" size="lg" disabled={pending || hasSession === null}>
        {pending || hasSession === null ? <Spinner /> : null}
        {t("auth.reset.submit")}
      </Button>
    </form>
  );
}
