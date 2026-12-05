"use client";

import { useState, useTransition } from "react";
import { ExternalLink, Eye, EyeOff, Send, Trash2, Unlock } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { MarkdownField } from "@/components/content/markdown-field";
import { STATUS_VARIANT, type CourseStatus } from "@/components/courses/status";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, NativeSelect } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import {
  createExerciseAction,
  deleteExerciseAction,
  releaseSolutionAction,
  setExerciseStatusAction,
  updateExerciseAction,
} from "@/features/assessments/exercise-actions";
import { DIFFICULTIES, SOLUTION_VISIBILITY } from "@/features/assessments/schemas";
import { Link, useRouter } from "@/i18n/navigation";
import type { Curriculum } from "@/lib/data/public";
import { ScopeFields, type ChapterOption, type CourseOption, type Scope } from "./scope-fields";

export interface ExerciseInitial {
  id: string;
  title: string;
  levelId: string;
  subjectId: string;
  chapterId: string;
  courseId: string;
  difficulty: (typeof DIFFICULTIES)[number];
  accessType: "free" | "premium";
  solutionVisibility: (typeof SOLUTION_VISIBILITY)[number];
  solutionReleased: boolean;
  statement: string;
  hints: string;
  solution: string;
  tags: string[];
  status: CourseStatus;
}

export function ExerciseForm({
  curriculum,
  chapters,
  courses,
  initial,
}: {
  curriculum: Curriculum;
  chapters: ChapterOption[];
  courses: CourseOption[];
  initial?: ExerciseInitial;
}) {
  const t = useTranslations("assess.exercise");
  const tc = useTranslations();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [scope, setScope] = useState<Scope>({
    levelId: initial?.levelId ?? "",
    subjectId: initial?.subjectId ?? "",
    chapterId: initial?.chapterId ?? "",
    courseId: initial?.courseId ?? "",
  });
  const [statement, setStatement] = useState(initial?.statement ?? "");
  const [hints, setHints] = useState(initial?.hints ?? "");
  const [solution, setSolution] = useState(initial?.solution ?? "");
  const [visibility, setVisibility] = useState(initial?.solutionVisibility ?? "after_attempt");
  const [invalid, setInvalid] = useState<{ field?: string; error: string } | null>(null);

  function submit(form: HTMLFormElement) {
    const fd = new FormData(form);
    setInvalid(null);
    const input = {
      title: String(fd.get("title") ?? ""),
      levelId: scope.levelId,
      subjectId: scope.subjectId,
      chapterId: scope.chapterId,
      courseId: scope.courseId ?? "",
      difficulty: String(fd.get("difficulty") ?? "medium"),
      accessType: String(fd.get("accessType") ?? "free"),
      solutionVisibility: visibility,
      statement,
      hints,
      solution,
      tags: String(fd.get("tags") ?? ""),
    } as Parameters<typeof createExerciseAction>[0];
    startTransition(async () => {
      const result = initial ? await updateExerciseAction(initial.id, input) : await createExerciseAction(input);
      if (result.ok) {
        toast.success(t("saved"));
        router.refresh();
      } else {
        setInvalid({ field: result.field, error: result.error });
        toast.error(result.error === "notTaught" || result.error === "courseMismatch" ? t(result.error) : t("error"));
      }
    });
  }

  function status(next: "draft" | "published" | "archived") {
    if (!initial) return;
    startTransition(async () => {
      const result = await setExerciseStatusAction(initial.id, next);
      if (result.ok) {
        toast.success(t(`status.${next}Done`));
        router.refresh();
      } else {
        toast.error(result.error === "noSolution" ? t("noSolution") : t("error"));
      }
    });
  }

  function release() {
    if (!initial) return;
    startTransition(async () => {
      const result = await releaseSolutionAction(initial.id);
      if (result.ok) {
        toast.success(t("released"));
        router.refresh();
      } else toast.error(t("error"));
    });
  }

  function remove() {
    if (!initial || !window.confirm(t("deleteConfirm"))) return;
    startTransition(async () => {
      const result = await deleteExerciseAction(initial.id);
      if (!result.ok) toast.error(t("error"));
    });
  }

  const required = (field: string) => (invalid?.field === field ? tc("validation.required") : null);

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        submit(e.currentTarget);
      }}
    >
      {initial ? (
        <div className="flex flex-wrap items-center gap-2 rounded-2xl border bg-card p-3">
          <Badge variant={STATUS_VARIANT[initial.status]}>{tc(`courses.status.${initial.status}`)}</Badge>
          {initial.status !== "published" ? (
            <Button type="button" size="sm" disabled={pending} onClick={() => status("published")}>
              <Send aria-hidden />
              {t("publish")}
            </Button>
          ) : (
            <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => status("draft")}>
              <EyeOff aria-hidden />
              {t("unpublish")}
            </Button>
          )}
          {initial.status === "published" ? (
            <Button asChild size="sm" variant="ghost">
              <Link href={`/exercises/${initial.id}`}>
                <ExternalLink aria-hidden />
                {t("open")}
              </Link>
            </Button>
          ) : null}
          {initial.solutionVisibility === "on_release" && !initial.solutionReleased ? (
            <Button type="button" size="sm" variant="secondary" disabled={pending} onClick={release}>
              <Unlock aria-hidden />
              {t("release")}
            </Button>
          ) : null}
          {initial.solutionVisibility === "on_release" && initial.solutionReleased ? (
            <span className="flex items-center gap-1 text-sm text-success">
              <Eye aria-hidden className="size-4" />
              {t("releasedLabel")}
            </span>
          ) : null}
        </div>
      ) : null}

      <Field id="title" label={t("title")} error={required("title")}>
        {(p) => <Input {...p} name="title" required minLength={2} maxLength={200} defaultValue={initial?.title} />}
      </Field>
      <ScopeFields
        curriculum={curriculum}
        chapters={chapters}
        courses={courses}
        value={scope}
        onChange={setScope}
        errorField={invalid?.field}
        errorText={invalid?.error === "notTaught" || invalid?.error === "courseMismatch" ? t(invalid.error) : undefined}
      />
      <MarkdownField id="statement" label={t("statement")} hint={t("statementHint")} value={statement} onChange={setStatement} maxLength={50000} required error={required("statement")} minHeight="min-h-56" />
      <MarkdownField id="hints" label={t("hints")} hint={t("hintsHint")} value={hints} onChange={setHints} maxLength={10000} optionalLabel={tc("common.optional")} minHeight="min-h-24" />
      <MarkdownField id="solution" label={t("solution")} hint={t("solutionHint")} value={solution} onChange={setSolution} maxLength={100000} minHeight="min-h-56" />

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-semibold">{t("visibility")}</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {SOLUTION_VISIBILITY.map((v) => (
            <label key={v} className="flex items-start gap-2 rounded-xl border px-3 py-3 has-[:checked]:border-primary has-[:checked]:bg-ink-50 dark:has-[:checked]:bg-ink-900/40">
              <input type="radio" name="solutionVisibility" value={v} checked={visibility === v} onChange={() => setVisibility(v)} className="mt-1 size-4 accent-[var(--primary)]" />
              <span>
                <span className="block text-sm font-medium">{t(`visibilityOptions.${v}`)}</span>
                <span className="text-xs text-muted-foreground">{t(`visibilityHints.${v}`)}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-3">
        <Field id="difficulty" label={t("difficulty")}>
          {(p) => (
            <NativeSelect {...p} name="difficulty" defaultValue={initial?.difficulty ?? "medium"}>
              {DIFFICULTIES.map((d) => (
                <option key={d} value={d}>
                  {tc(`assess.difficulty.${d}`)}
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
        <Field id="tags" label={t("tags")} optionalLabel={tc("common.optional")}>
          {(p) => <Input {...p} name="tags" maxLength={1000} defaultValue={initial?.tags.join("، ") ?? ""} />}
        </Field>
      </div>

      <div className="sticky bottom-20 z-10 flex flex-wrap items-center gap-2 rounded-2xl border bg-card/95 p-3 backdrop-blur lg:bottom-4">
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? <Spinner /> : null}
          {initial ? (pending ? tc("common.saving") : tc("common.save")) : t("create")}
        </Button>
        {initial ? (
          <Button type="button" variant="ghost" className="ms-auto text-danger" disabled={pending} onClick={remove}>
            <Trash2 aria-hidden />
            {t("delete")}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
