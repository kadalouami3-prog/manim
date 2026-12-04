"use client";

import { startTransition, useActionState, useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { createCourseAction, updateCourseAction } from "@/features/courses/actions";
import { useRouter } from "@/i18n/navigation";
import type { Curriculum } from "@/lib/data/public";
import { localized } from "@/lib/utils";

export interface CourseInitial {
  id: string;
  title: string;
  subtitle: string | null;
  levelId: string;
  subjectId: string;
  streamIds: string[];
  description: string | null;
  accessType: "free" | "premium";
  included: boolean;
  price: number | null;
  tags: string[];
}

export function CourseForm({ curriculum, initial }: { curriculum: Curriculum; initial?: CourseInitial }) {
  const t = useTranslations("teacherCourses.form");
  const tc = useTranslations();
  const locale = useLocale();
  const router = useRouter();
  const [state, action, pending] = useActionState(initial ? updateCourseAction : createCourseAction, null);
  const [levelId, setLevelId] = useState(initial?.levelId ?? "");
  const [accessType, setAccessType] = useState(initial?.accessType ?? "free");

  useEffect(() => {
    if (!state) return;
    if (state.ok) {
      toast.success(t("saved"));
      router.refresh();
    } else if (state.error !== "invalid" && state.error !== "notTaught") {
      toast.error(t("error"));
    }
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  const subjects = useMemo(() => {
    const ids = new Set(curriculum.levelSubjects.filter((ls) => ls.level_id === levelId).map((ls) => ls.subject_id));
    return curriculum.subjects.filter((s) => ids.has(s.id));
  }, [curriculum, levelId]);
  const streams = useMemo(() => {
    const ids = new Set(curriculum.levelStreams.filter((ls) => ls.level_id === levelId).map((ls) => ls.stream_id));
    return curriculum.streams.filter((s) => ids.has(s.id));
  }, [curriculum, levelId]);

  const field = state && !state.ok ? state.field : undefined;
  const err = (name: string, message: string) => (field === name ? message : null);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        // Submitted through a transition (not the form action prop) so the
        // fields are not reset when the server reports a problem.
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        startTransition(() => action(formData));
      }}
    >
      {initial ? <input type="hidden" name="courseId" value={initial.id} /> : null}
      <Field id="title" label={t("title")} error={err("title", tc("validation.nameMin"))}>
        {(p) => <Input {...p} name="title" required minLength={3} maxLength={200} defaultValue={initial?.title} />}
      </Field>
      <Field id="subtitle" label={t("subtitle")} optionalLabel={tc("common.optional")}>
        {(p) => <Input {...p} name="subtitle" maxLength={300} defaultValue={initial?.subtitle ?? ""} />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="levelId" label={t("level")} error={err("levelId", tc("validation.level"))}>
          {(p) => (
            <NativeSelect {...p} name="levelId" required value={levelId} onChange={(e) => setLevelId(e.target.value)}>
              <option value="">{tc("common.select")}</option>
              {(["middle", "secondary"] as const).map((cycle) => (
                <optgroup key={cycle} label={tc(`cycles.${cycle}`)}>
                  {curriculum.levels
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
        <Field id="subjectId" label={t("subject")} error={err("subjectId", t("notTaught"))}>
          {(p) => (
            <NativeSelect {...p} name="subjectId" required defaultValue={initial?.subjectId ?? ""} key={levelId}>
              <option value="">{tc("common.select")}</option>
              {subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {localized(s, "name", locale)}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
      </div>
      {streams.length > 0 ? (
        <fieldset className="flex flex-col gap-2" key={`streams-${levelId}`}>
          <legend className="text-sm font-semibold">{t("streams")}</legend>
          <p className="text-sm text-muted-foreground">{t("streamsHint")}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {streams.map((s) => (
              <label key={s.id} className="flex items-center gap-2 rounded-xl border px-3 py-2">
                <input
                  type="checkbox"
                  name="streamIds"
                  value={s.id}
                  defaultChecked={initial?.streamIds.includes(s.id)}
                  className="size-4 accent-[var(--primary)]"
                />
                <span className="text-sm">{localized(s, "name", locale)}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      <Field id="description" label={t("description")} hint={t("descriptionHint")} optionalLabel={tc("common.optional")}>
        {(p) => <Textarea {...p} name="description" maxLength={20000} className="min-h-32" defaultValue={initial?.description ?? ""} />}
      </Field>
      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-semibold">{t("access")}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {(["free", "premium"] as const).map((value) => (
            <label key={value} className="flex items-center gap-2 rounded-xl border px-3 py-3 has-[:checked]:border-primary has-[:checked]:bg-ink-50 dark:has-[:checked]:bg-ink-900/40">
              <input
                type="radio"
                name="accessType"
                value={value}
                checked={accessType === value}
                onChange={() => setAccessType(value)}
                className="size-4 accent-[var(--primary)]"
              />
              <span className="text-sm font-medium">{value === "free" ? t("accessFree") : t("accessPremium")}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {accessType === "premium" ? (
        <div className="grid gap-4 rounded-2xl border border-dashed p-4 sm:grid-cols-2">
          <label className="flex items-center gap-2 sm:col-span-2">
            <input type="checkbox" name="included" defaultChecked={initial?.included ?? true} className="size-5 accent-[var(--primary)]" />
            <span className="font-medium">{t("included")}</span>
          </label>
          <Field id="price" label={t("price")} hint={t("priceHint")} error={err("price", t("error"))}>
            {(p) => <Input {...p} name="price" inputMode="numeric" pattern="[0-9]*" dir="ltr" defaultValue={initial?.price?.toString() ?? ""} />}
          </Field>
        </div>
      ) : null}
      <Field id="tags" label={t("tags")} hint={t("tagsHint")} optionalLabel={tc("common.optional")}>
        {(p) => <Input {...p} name="tags" maxLength={1000} defaultValue={initial?.tags.join("، ") ?? ""} />}
      </Field>
      <Button type="submit" size="lg" disabled={pending} className="self-start">
        {pending ? <Spinner /> : null}
        {initial ? (pending ? tc("common.saving") : tc("common.save")) : t("create")}
      </Button>
    </form>
  );
}
