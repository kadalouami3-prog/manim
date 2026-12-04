"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Spinner } from "@/components/ui/spinner";
import { mapAuthError, type AuthErrorCode } from "@/features/auth/errors";
import { fieldErrors, loginSchema, type FieldErrors } from "@/features/auth/schemas";
import { Link, useRouter } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/client";
import { safeNextPath } from "@/lib/utils";

const URL_ERRORS: AuthErrorCode[] = ["link_invalid", "account_suspended", "session_missing"];

export function LoginForm() {
  const t = useTranslations();
  const router = useRouter();
  const params = useSearchParams();
  const urlError = params.get("error") as AuthErrorCode | null;
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<AuthErrorCode | null>(
    urlError && URL_ERRORS.includes(urlError) ? urlError : null,
  );
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const parsed = loginSchema.safeParse(data);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setFormError(null);
    setPending(true);
    try {
      const supabase = createClient();
      const { data: auth, error } = await supabase.auth.signInWithPassword(parsed.data);
      if (error || !auth.user) {
        setFormError(mapAuthError(error));
        return;
      }
      const { data: profile } = await supabase.from("profiles").select("status").eq("id", auth.user.id).maybeSingle();
      if (profile?.status === "suspended") {
        await supabase.auth.signOut();
        setFormError("account_suspended");
        return;
      }
      router.replace(safeNextPath(params.get("next")));
      router.refresh();
    } catch {
      setFormError("unknown");
    } finally {
      setPending(false);
    }
  }

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {formError ? <Alert variant="danger">{t(`auth.errors.${formError}`)}</Alert> : null}
      <Field id="email" label={t("auth.fields.email")} error={errors.email ? t(`validation.${errors.email}`) : null}>
        {(p) => <Input {...p} name="email" type="email" autoComplete="email" inputMode="email" dir="ltr" required />}
      </Field>
      <Field
        id="password"
        label={t("auth.fields.password")}
        error={errors.password ? t(`validation.${errors.password}`) : null}
      >
        {(p) => <PasswordInput {...p} name="password" autoComplete="current-password" required />}
      </Field>
      <div className="-mt-1 text-end">
        <Link href="/forgot-password" className="text-sm font-medium text-primary hover:underline">
          {t("auth.login.forgot")}
        </Link>
      </div>
      <Button type="submit" size="lg" disabled={pending}>
        {pending ? <Spinner /> : null}
        {t("auth.login.submit")}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        {t("auth.login.noAccount")}{" "}
        <Link href="/signup" className="font-semibold text-primary hover:underline">
          {t("auth.login.signupLink")}
        </Link>
      </p>
    </form>
  );
}
