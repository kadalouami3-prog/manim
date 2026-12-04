"use client";

import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { GraduationCap, Presentation } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, NativeSelect } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Spinner } from "@/components/ui/spinner";
import { mapAuthError, type AuthErrorCode } from "@/features/auth/errors";
import { fieldErrors, signupSchema, type FieldErrors } from "@/features/auth/schemas";
import { Link, useRouter } from "@/i18n/navigation";
import type { Curriculum } from "@/lib/data/public";
import { createClient } from "@/lib/supabase/client";
import { cn, localized } from "@/lib/utils";

type Props = {
  curriculum: Pick<Curriculum, "levels" | "streams" | "levelStreams"> | null;
  registrationOpen: boolean;
  teacherApplicationsOpen: boolean;
};

export function SignupForm({ curriculum, registrationOpen, teacherApplicationsOpen }: Props) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const params = useSearchParams();
  const [accountType, setAccountType] = useState<"student" | "teacher">(
    params.get("type") === "teacher" && teacherApplicationsOpen ? "teacher" : "student",
  );
  const [levelCode, setLevelCode] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<AuthErrorCode | null>(null);
  const [pending, setPending] = useState(false);

  const streamOptions = useMemo(() => {
    if (!curriculum) return [];
    const level = curriculum.levels.find((l) => l.code === levelCode);
    if (!level) return [];
    const ids = new Set(curriculum.levelStreams.filter((ls) => ls.level_id === level.id).map((ls) => ls.stream_id));
    return curriculum.streams.filter((s) => ids.has(s.id));
  }, [curriculum, levelCode]);

  if (!registrationOpen) {
    return <Alert variant="warning">{t("auth.signup.closed")}</Alert>;
  }

  const err = (key: string) => (errors[key] ? t(`validation.${errors[key]}`) : null);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const parsed = signupSchema.safeParse({
      fullName: form.get("fullName"),
      email: form.get("email"),
      password: form.get("password"),
      accountType,
      levelCode: accountType === "student" ? form.get("levelCode") || undefined : undefined,
      streamCode: accountType === "student" ? form.get("streamCode") || undefined : undefined,
      terms: form.get("terms") === "on",
    });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    if (streamOptions.length > 0 && accountType === "student" && !parsed.data.streamCode) {
      setErrors({ streamCode: "required" });
      return;
    }
    setErrors({});
    setFormError(null);
    setPending(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signUp({
        email: parsed.data.email,
        password: parsed.data.password,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/confirm`,
          data: {
            full_name: parsed.data.fullName,
            account_type: parsed.data.accountType,
            level_code: parsed.data.levelCode ?? null,
            stream_code: parsed.data.streamCode ?? null,
            locale,
          },
        },
      });
      if (error) {
        setFormError(mapAuthError(error));
        return;
      }
      if (data.session) {
        router.replace("/dashboard");
        router.refresh();
      } else {
        router.push(`/check-email?email=${encodeURIComponent(parsed.data.email)}`);
      }
    } catch {
      setFormError("unknown");
    } finally {
      setPending(false);
    }
  }

  const types = [
    { value: "student" as const, icon: GraduationCap, label: t("auth.signup.student"), disabled: false },
    { value: "teacher" as const, icon: Presentation, label: t("auth.signup.teacher"), disabled: !teacherApplicationsOpen },
  ];

  return (
    <form method="post" onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      {formError ? <Alert variant="danger">{t(`auth.errors.${formError}`)}</Alert> : null}

      <fieldset>
        <legend className="mb-1.5 text-sm font-semibold">{t("auth.signup.accountType")}</legend>
        <div className="grid grid-cols-2 gap-2" role="radiogroup">
          {types.map((type) => (
            <label
              key={type.value}
              className={cn(
                "flex cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 py-3 font-semibold transition-colors has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/30",
                accountType === type.value ? "border-primary bg-ink-50 text-ink-800 dark:bg-ink-900/60 dark:text-ink-100" : "hover:bg-surface",
                type.disabled && "cursor-not-allowed opacity-50",
              )}
            >
              <input
                type="radio"
                name="accountType"
                value={type.value}
                checked={accountType === type.value}
                disabled={type.disabled}
                onChange={() => setAccountType(type.value)}
                className="sr-only"
              />
              <type.icon aria-hidden className="size-5" />
              {type.label}
            </label>
          ))}
        </div>
        {accountType === "teacher" ? <p className="mt-2 text-sm text-muted-foreground">{t("auth.signup.teacherNote")}</p> : null}
      </fieldset>

      <Field id="fullName" label={t("auth.fields.fullName")} error={err("fullName")}>
        {(p) => <Input {...p} name="fullName" autoComplete="name" required maxLength={120} />}
      </Field>
      <Field id="email" label={t("auth.fields.email")} error={err("email")}>
        {(p) => <Input {...p} name="email" type="email" autoComplete="email" inputMode="email" dir="ltr" required />}
      </Field>
      <Field id="password" label={t("auth.fields.password")} hint={t("auth.fields.passwordHint")} error={err("password")}>
        {(p) => <PasswordInput {...p} name="password" autoComplete="new-password" required />}
      </Field>

      {accountType === "student" && curriculum ? (
        <>
          <Field id="levelCode" label={t("auth.signup.level")} error={err("levelCode")}>
            {(p) => (
              <NativeSelect {...p} name="levelCode" value={levelCode} onChange={(e) => setLevelCode(e.target.value)} required>
                <option value="">{t("common.select")}</option>
                {(["middle", "secondary"] as const).map((cycle) => (
                  <optgroup key={cycle} label={t(`cycles.${cycle}`)}>
                    {curriculum.levels
                      .filter((l) => l.cycle === cycle)
                      .map((l) => (
                        <option key={l.id} value={l.code}>
                          {localized(l, "name", locale)}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </NativeSelect>
            )}
          </Field>
          {streamOptions.length > 0 ? (
            <Field id="streamCode" label={t("auth.signup.stream")} hint={t("auth.signup.streamHint")} error={err("streamCode")}>
              {(p) => (
                <NativeSelect {...p} name="streamCode" defaultValue="" key={levelCode} required>
                  <option value="">{t("common.select")}</option>
                  {streamOptions.map((s) => (
                    <option key={s.id} value={s.code}>
                      {localized(s, "name", locale)}
                    </option>
                  ))}
                </NativeSelect>
              )}
            </Field>
          ) : null}
        </>
      ) : null}

      <div>
        <label className="flex items-start gap-3 text-sm">
          <input
            type="checkbox"
            name="terms"
            className="mt-0.5 size-5 shrink-0 rounded border-input accent-primary"
            aria-invalid={errors.terms ? true : undefined}
            aria-describedby={errors.terms ? "terms-error" : undefined}
          />
          <span>
            {t.rich("auth.signup.terms", {
              link: (chunks) => (
                <Link href="/legal" target="_blank" className="font-semibold text-primary underline-offset-4 hover:underline">
                  {chunks}
                </Link>
              ),
            })}
          </span>
        </label>
        {errors.terms ? (
          <p id="terms-error" className="mt-1.5 text-sm text-danger">
            {t(`validation.${errors.terms}`)}
          </p>
        ) : null}
      </div>

      <Button type="submit" size="lg" disabled={pending}>
        {pending ? <Spinner /> : null}
        {t("auth.signup.submit")}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        {t("auth.signup.haveAccount")}{" "}
        <Link href="/login" className="font-semibold text-primary hover:underline">
          {t("auth.signup.loginLink")}
        </Link>
      </p>
    </form>
  );
}
