"use client";

import { useDeferredValue, useState, useTransition } from "react";
import { ExternalLink, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { RichText } from "@/components/content/rich-text";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { deleteExerciseAction, saveExerciseAction } from "@/features/assessments/actions";
import { DIFFICULTIES, SOLUTION_VISIBILITY } from "@/features/assessments/schemas";
import { Link, useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

export interface ExerciseInitial {
  id: string | null;
  courseId: string;
  title: string;
  statement: string;
  solution: string;
  hints: string;
  difficulty: (typeof DIFFICULTIES)[number];
  lessonId: string | null;
  chapterId: string | null;
  visibility: (typeof SOLUTION_VISIBILITY)[number];
  released: boolean;
  published: boolean;
}

/** Text area with a live Markdown + LaTeX preview (side by side on large screens, tabs on phones). */
export function MathEditor({
  id,
  label,
  hint,
  value,
  onChange,
  maxLength,
  required,
  minHeight = "min-h-56",
}: {
  id: string;
  label: string;
  hint?: string;
  value: string;
  onChange: (v: string) => void;
  maxLength: number;
  required?: boolean;
  minHeight?: string;
}) {
  const t = useTranslations("teacherCourses.lesson");
  const [tab, setTab] = useState<"write" | "preview">("write");
  const preview = useDeferredValue(value);
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <label htmlFor={id} className="text-sm font-semibold">
          {label}
        </label>
        <div role="tablist" className="inline-flex rounded-xl border bg-surface p-0.5 text-sm lg:hidden">
          {(["write", "preview"] as const).map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={cn("rounded-lg px-3 py-1.5 font-medium", tab === key ? "bg-card shadow-sm" : "text-muted-foreground")}
            >
              {t(key)}
            </button>
          ))}
        </div>
      </div>
      {hint ? (
        <p className="text-sm text-muted-foreground" id={`${id}-hint`}>
          {hint}
        </p>
      ) : null}
      <div className="grid gap-3 lg:grid-cols-2">
        <Textarea
          id={id}
          aria-describedby={hint ? `${id}-hint` : undefined}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          maxLength={maxLength}
          required={required}
          dir="auto"
          className={cn(minHeight, "text-[15px] leading-7", tab === "preview" && "max-lg:hidden")}
        />
        <div aria-label={t("preview")} className={cn(minHeight, "overflow-auto rounded-xl border bg-card px-4 py-3", tab === "write" && "max-lg:hidden")}>
          {preview.trim() ? <RichText source={preview} /> : <p className="text-sm text-muted-foreground">{t("previewEmpty")}</p>}
        </div>
      </div>
    </div>
  );
}

export function ExerciseForm({
  initial,
  lessons,
  chapters,
}: {
  initial: ExerciseInitial;
  lessons: { id: string; title: string }[];
  chapters: { id: string; title: string }[];
}) {
  const t = useTranslations("exercises.form");
  const ta = useTranslations("assess");
  const tc = useTranslations();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [x, setX] = useState(initial);
  const [invalid, setInvalid] = useState<string | undefined>();
  const set = <K extends keyof ExerciseInitial>(key: K, value: ExerciseInitial[K]) => setX((prev) => ({ ...prev, [key]: value }));
  const base = `/dashboard/teacher/courses/${initial.courseId}`;

  function save() {
    setInvalid(undefined);
    startTransition(async () => {
      const result = await saveExerciseAction({ ...x, lessonId: x.lessonId ?? "", chapterId: x.chapterId ?? "" });
      if (result.ok) {
        toast.success(t("saved"));
        if (!x.id) router.replace(`${base}/exercises/${result.id}`);
        else router.refresh();
      } else {
        setInvalid(result.field);
        toast.error(result.error === "denied" ? t("denied") : t("error"));
      }
    });
  }

  function remove() {
    if (!x.id || !window.confirm(t("deleteConfirm"))) return;
    startTransition(async () => {
      const result = await deleteExerciseAction(initial.courseId, x.id!);
      if (result.ok) {
        toast.success(t("deleted"));
        router.replace(base);
      } else toast.error(t("error"));
    });
  }

  return (
    <form
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <Field id="title" label={t("title")} error={invalid === "title" ? tc("validation.required") : null}>
        {(p) => <Input {...p} value={x.title} onChange={(e) => set("title", e.target.value)} required minLength={2} maxLength={200} />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field id="difficulty" label={t("difficulty")}>
          {(p) => (
            <NativeSelect {...p} value={x.difficulty} onChange={(e) => set("difficulty", e.target.value as ExerciseInitial["difficulty"])}>
              {DIFFICULTIES.map((d) => (
                <option key={d} value={d}>
                  {ta(`difficulty.${d}`)}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field id="lessonId" label={t("lesson")}>
          {(p) => (
            <NativeSelect {...p} value={x.lessonId ?? ""} onChange={(e) => set("lessonId", e.target.value || null)}>
              <option value="">{t("noLesson")}</option>
              {lessons.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.title}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field id="chapterId" label={t("chapter")}>
          {(p) => (
            <NativeSelect {...p} value={x.chapterId ?? ""} onChange={(e) => set("chapterId", e.target.value || null)}>
              <option value="">{t("noChapter")}</option>
              {chapters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
      </div>

      <MathEditor id="statement" label={t("statement")} hint={t("mathHint")} value={x.statement} onChange={(v) => set("statement", v)} maxLength={50000} required />
      <MathEditor id="hints" label={t("hints")} hint={t("hintsHint")} value={x.hints} onChange={(v) => set("hints", v)} maxLength={10000} minHeight="min-h-28" />
      <MathEditor id="solution" label={t("solution")} hint={t("solutionHint")} value={x.solution} onChange={(v) => set("solution", v)} maxLength={100000} />

      <div className="flex flex-col gap-3 rounded-2xl border p-4">
        <Field id="visibility" label={t("visibility")}>
          {(p) => (
            <NativeSelect {...p} value={x.visibility} onChange={(e) => set("visibility", e.target.value as ExerciseInitial["visibility"])}>
              {SOLUTION_VISIBILITY.map((v) => (
                <option key={v} value={v}>
                  {t(`visibilityOptions.${v}`)}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        {x.visibility === "on_release" ? (
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={x.released} onChange={(e) => set("released", e.target.checked)} className="size-5 accent-[var(--primary)]" />
            <span className="font-medium">{t("released")}</span>
          </label>
        ) : null}
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={x.published} onChange={(e) => set("published", e.target.checked)} className="size-5 accent-[var(--primary)]" />
          <span className="font-medium">{t("published")}</span>
        </label>
      </div>

      <div className="sticky bottom-20 z-10 flex flex-wrap items-center gap-2 rounded-2xl border bg-card/95 p-3 backdrop-blur lg:bottom-4">
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? <Spinner /> : null}
          {pending ? tc("common.saving") : tc("common.save")}
        </Button>
        {x.id ? (
          <>
            <Button asChild variant="ghost">
              <Link href={`/courses/${initial.courseId}/exercises/${x.id}`}>
                <ExternalLink aria-hidden />
                {t("open")}
              </Link>
            </Button>
            <Button type="button" variant="ghost" className="ms-auto text-danger" disabled={pending} onClick={remove}>
              <Trash2 aria-hidden />
              {t("delete")}
            </Button>
          </>
        ) : null}
      </div>
    </form>
  );
}
