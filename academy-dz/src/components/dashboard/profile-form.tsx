"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input, NativeSelect } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { updateProfileAction } from "@/features/profile/actions";
import { usePathname, useRouter } from "@/i18n/navigation";
import { routing } from "@/i18n/routing";
import type { Curriculum, WilayaRow } from "@/lib/data/public";
import { localized } from "@/lib/utils";

export interface ProfileInitial {
  email: string;
  fullName: string;
  phone: string | null;
  wilayaCode: number | null;
  preferredLocale: string;
  student: null | {
    levelId: string | null;
    streamId: string | null;
    schoolName: string | null;
    leaderboardVisibility: "public" | "anonymous" | "hidden";
  };
}

export function ProfileForm({
  initial,
  wilayas,
  curriculum,
}: {
  initial: ProfileInitial;
  wilayas: WilayaRow[];
  curriculum: Pick<Curriculum, "levels" | "streams" | "levelStreams"> | null;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();
  const [state, action, pending] = useActionState(updateProfileAction, null);
  const [levelId, setLevelId] = useState(initial.student?.levelId ?? "");

  useEffect(() => {
    if (!state) return;
    if (state.ok) {
      toast.success(t("profile.saved"));
      if (state.locale && state.locale !== locale) router.replace(pathname, { locale: state.locale });
      else router.refresh();
    } else if (state.error !== "invalid_input") {
      toast.error(t("profile.error"));
    }
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  const streams = useMemo(() => {
    if (!curriculum || !levelId) return [];
    const ids = new Set(curriculum.levelStreams.filter((ls) => ls.level_id === levelId).map((ls) => ls.stream_id));
    return curriculum.streams.filter((s) => ids.has(s.id));
  }, [curriculum, levelId]);

  const err = (key: string) => {
    const code = state && !state.ok ? state.fieldErrors?.[key] : undefined;
    return code ? t(`validation.${code}`) : null;
  };

  return (
    <form action={action} className="flex flex-col gap-5">
      <Card>
        <CardHeader>
          <CardTitle>{t("profile.personal")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Field id="fullName" label={t("auth.fields.fullName")} error={err("fullName")}>
            {(p) => <Input {...p} name="fullName" defaultValue={initial.fullName} autoComplete="name" maxLength={120} required />}
          </Field>
          <Field id="email" label={t("profile.email")} hint={t("profile.emailHint")}>
            {(p) => <Input {...p} value={initial.email} readOnly disabled dir="ltr" />}
          </Field>
          <Field id="phone" label={t("profile.phone")} optionalLabel={t("common.optional")} error={err("phone")}>
            {(p) => (
              <Input {...p} name="phone" type="tel" inputMode="tel" dir="ltr" autoComplete="tel" placeholder="0550123456" defaultValue={initial.phone ?? ""} />
            )}
          </Field>
          <Field id="wilayaCode" label={t("profile.wilaya")} optionalLabel={t("common.optional")} error={err("wilayaCode")}>
            {(p) => (
              <NativeSelect {...p} name="wilayaCode" defaultValue={initial.wilayaCode?.toString() ?? ""}>
                <option value="">{t("common.select")}</option>
                {wilayas.map((w) => (
                  <option key={w.code} value={w.code}>
                    {String(w.code).padStart(2, "0")} — {locale === "ar" ? w.name_ar : w.name_fr}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
          <Field id="preferredLocale" label={t("profile.locale")}>
            {(p) => (
              <NativeSelect {...p} name="preferredLocale" defaultValue={initial.preferredLocale}>
                {routing.locales.map((l) => (
                  <option key={l} value={l}>
                    {t(`languages.${l}`)}
                  </option>
                ))}
              </NativeSelect>
            )}
          </Field>
        </CardContent>
      </Card>

      {initial.student ? (
        <>
          <Card>
            <CardHeader>
              <CardTitle>{t("profile.studies")}</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <Field id="levelId" label={t("auth.signup.level")} error={err("levelId")}>
                {(p) => (
                  <NativeSelect {...p} name="levelId" value={levelId} onChange={(e) => setLevelId(e.target.value)}>
                    <option value="">{t("common.select")}</option>
                    {(["middle", "secondary"] as const).map((cycle) => (
                      <optgroup key={cycle} label={t(`cycles.${cycle}`)}>
                        {(curriculum?.levels ?? [])
                          .filter((l) => l.cycle === cycle)
                          .map((l) => (
                            <option key={l.id} value={l.id}>
                              {localized(l, "name", locale)}
                            </option>
                          ))}
                      </optgroup>
                    ))}
                  </NativeSelect>
                )}
              </Field>
              {streams.length > 0 ? (
                <Field id="streamId" label={t("auth.signup.stream")} error={err("streamId")}>
                  {(p) => (
                    <NativeSelect
                      {...p}
                      key={levelId}
                      name="streamId"
                      defaultValue={streams.some((s) => s.id === initial.student?.streamId) ? (initial.student?.streamId ?? "") : ""}
                    >
                      <option value="">{t("common.select")}</option>
                      {streams.map((s) => (
                        <option key={s.id} value={s.id}>
                          {localized(s, "name", locale)}
                        </option>
                      ))}
                    </NativeSelect>
                  )}
                </Field>
              ) : (
                <input type="hidden" name="streamId" value="" />
              )}
              <Field id="schoolName" label={t("profile.school")} optionalLabel={t("common.optional")} error={err("schoolName")} className="sm:col-span-2">
                {(p) => <Input {...p} name="schoolName" maxLength={200} defaultValue={initial.student?.schoolName ?? ""} />}
              </Field>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{t("profile.privacy")}</CardTitle>
            </CardHeader>
            <CardContent>
              <fieldset>
                <legend className="mb-2 text-sm font-semibold">{t("profile.leaderboard")}</legend>
                <div className="grid gap-2 sm:grid-cols-3">
                  {(["public", "anonymous", "hidden"] as const).map((v) => (
                    <label
                      key={v}
                      className="flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-ink-50 dark:has-[:checked]:bg-ink-900/60"
                    >
                      <input type="radio" name="leaderboardVisibility" value={v} defaultChecked={initial.student?.leaderboardVisibility === v} className="size-4 accent-primary" />
                      {t(`profile.leaderboardOptions.${v}`)}
                    </label>
                  ))}
                </div>
              </fieldset>
            </CardContent>
          </Card>
        </>
      ) : null}

      <div className="sticky bottom-20 z-10 lg:static">
        <Button type="submit" size="lg" disabled={pending} className="w-full shadow-lg sm:w-auto lg:shadow-none">
          {pending ? <Spinner /> : null}
          {pending ? t("common.saving") : t("common.save")}
        </Button>
      </div>
    </form>
  );
}
