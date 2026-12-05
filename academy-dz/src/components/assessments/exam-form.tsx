"use client";

import { startTransition, useActionState, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { createExamAction, updateExamAction } from "@/features/assessments/exam-actions";
import { EXAM_KINDS, REVIEW_MODES, isoToAlgiersLocal } from "@/features/assessments/schemas";
import { useRouter } from "@/i18n/navigation";
import type { Curriculum } from "@/lib/data/public";
import { ScopeFields, type ChapterOption, type CourseOption, type Scope } from "./scope-fields";

export interface ExamInitial {
  id: string;
  title: string;
  description: string | null;
  levelId: string;
  subjectId: string;
  chapterId: string;
  courseId: string;
  kind: (typeof EXAM_KINDS)[number];
  accessType: "free" | "premium";
  durationMinutes: number | null;
  maxAttempts: number | null;
  opensAt: string | null;
  closesAt: string | null;
  shuffleQuestions: boolean;
  shuffleChoices: boolean;
  reviewMode: (typeof REVIEW_MODES)[number];
  passingScore: number | null;
}

const MESSAGES = ["notTaught", "courseMismatch", "closesAfter", "closesRequired"] as const;

export function ExamForm({
  curriculum,
  chapters,
  courses,
  initial,
}: {
  curriculum: Curriculum;
  chapters: ChapterOption[];
  courses: CourseOption[];
  initial?: ExamInitial;
}) {
  const t = useTranslations("assess.exam");
  const tc = useTranslations();
  const router = useRouter();
  const [state, action, pending] = useActionState(initial ? updateExamAction : createExamAction, null);
  const [scope, setScope] = useState<Scope>({
    levelId: initial?.levelId ?? "",
    subjectId: initial?.subjectId ?? "",
    chapterId: initial?.chapterId ?? "",
    courseId: initial?.courseId ?? "",
  });
  const [reviewMode, setReviewMode] = useState(initial?.reviewMode ?? "immediate");

  useEffect(() => {
    if (!state) return;
    if (state.ok) {
      toast.success(t("saved"));
      router.refresh();
    } else {
      toast.error((MESSAGES as readonly string[]).includes(state.error ?? "") ? t(`errors.${state.error}`) : t("error"));
    }
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  const field = state && !state.ok ? state.field : undefined;
  const message = state && !state.ok && (MESSAGES as readonly string[]).includes(state.error ?? "") ? t(`errors.${state.error}`) : tc("validation.required");
  const err = (name: string) => (field === name ? message : null);

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        startTransition(() => action(formData));
      }}
    >
      {initial ? <input type="hidden" name="examId" value={initial.id} /> : null}
      <Field id="title" label={t("title")} error={err("title")}>
        {(p) => <Input {...p} name="title" required minLength={2} maxLength={200} defaultValue={initial?.title} />}
      </Field>
      <ScopeFields curriculum={curriculum} chapters={chapters} courses={courses} value={scope} onChange={setScope} errorField={field} errorText={message} />
      <Field id="description" label={t("description")} hint={t("descriptionHint")} optionalLabel={tc("common.optional")}>
        {(p) => <Textarea {...p} name="description" maxLength={10000} className="min-h-24" defaultValue={initial?.description ?? ""} />}
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="kind" label={t("kind")}>
          {(p) => (
            <NativeSelect {...p} name="kind" defaultValue={initial?.kind ?? "quiz"}>
              {EXAM_KINDS.map((k) => (
                <option key={k} value={k}>
                  {tc(`assess.kinds.${k}`)}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field id="accessType" label={t("access")} hint={scope.courseId ? t("accessCourse") : undefined}>
          {(p) => (
            <NativeSelect {...p} name="accessType" defaultValue={initial?.accessType ?? "free"} disabled={Boolean(scope.courseId)}>
              <option value="free">{t("free")}</option>
              <option value="premium">{t("premium")}</option>
            </NativeSelect>
          )}
        </Field>
        <Field id="durationMinutes" label={t("duration")} hint={t("durationHint")} optionalLabel={tc("common.optional")} error={field === "durationMinutes" ? t("errors.range") : null}>
          {(p) => <Input {...p} name="durationMinutes" inputMode="numeric" pattern="[0-9]*" dir="ltr" defaultValue={initial?.durationMinutes?.toString() ?? ""} />}
        </Field>
        <Field id="maxAttempts" label={t("maxAttempts")} hint={t("maxAttemptsHint")} optionalLabel={tc("common.optional")} error={field === "maxAttempts" ? t("errors.range") : null}>
          {(p) => <Input {...p} name="maxAttempts" inputMode="numeric" pattern="[0-9]*" dir="ltr" defaultValue={initial?.maxAttempts?.toString() ?? ""} />}
        </Field>
        <Field id="opensAt" label={t("opensAt")} hint={t("timezoneHint")} optionalLabel={tc("common.optional")} error={err("opensAt")}>
          {(p) => <Input {...p} name="opensAt" type="datetime-local" dir="ltr" defaultValue={isoToAlgiersLocal(initial?.opensAt ?? null)} />}
        </Field>
        <Field id="closesAt" label={t("closesAt")} hint={t("timezoneHint")} optionalLabel={reviewMode === "after_close" ? undefined : tc("common.optional")} error={err("closesAt")}>
          {(p) => <Input {...p} name="closesAt" type="datetime-local" dir="ltr" defaultValue={isoToAlgiersLocal(initial?.closesAt ?? null)} />}
        </Field>
        <Field id="passingScore" label={t("passingScore")} hint={t("passingScoreHint")} optionalLabel={tc("common.optional")} error={field === "passingScore" ? t("errors.range") : null}>
          {(p) => <Input {...p} name="passingScore" inputMode="numeric" pattern="[0-9]*" dir="ltr" defaultValue={initial?.passingScore?.toString() ?? ""} />}
        </Field>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-semibold">{t("reviewMode")}</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {REVIEW_MODES.map((m) => (
            <label key={m} className="flex items-start gap-2 rounded-xl border px-3 py-3 has-[:checked]:border-primary has-[:checked]:bg-ink-50 dark:has-[:checked]:bg-ink-900/40">
              <input type="radio" name="reviewMode" value={m} checked={reviewMode === m} onChange={() => setReviewMode(m)} className="mt-1 size-4 accent-[var(--primary)]" />
              <span>
                <span className="block text-sm font-medium">{t(`reviewModes.${m}`)}</span>
                <span className="text-xs text-muted-foreground">{t(`reviewHints.${m}`)}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-col gap-2 rounded-2xl border p-4">
        <label className="flex items-center gap-2">
          <input type="checkbox" name="shuffleQuestions" defaultChecked={initial?.shuffleQuestions} className="size-5 accent-[var(--primary)]" />
          <span className="font-medium">{t("shuffleQuestions")}</span>
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" name="shuffleChoices" defaultChecked={initial?.shuffleChoices} className="size-5 accent-[var(--primary)]" />
          <span className="font-medium">{t("shuffleChoices")}</span>
        </label>
      </div>

      <Button type="submit" size="lg" disabled={pending} className="self-start">
        {pending ? <Spinner /> : null}
        {initial ? (pending ? tc("common.saving") : tc("common.save")) : t("create")}
      </Button>
    </form>
  );
}
