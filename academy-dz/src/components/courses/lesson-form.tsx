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
import { deleteLessonAction, saveLessonAction } from "@/features/courses/actions";
import { Link, useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

export interface LessonInitial {
  id: string;
  courseId: string;
  title: string;
  summary: string | null;
  sectionId: string | null;
  chapterId: string | null;
  durationMinutes: number | null;
  published: boolean;
  freePreview: boolean;
  body: string;
  videoUrl: string;
}

export function LessonForm({
  initial,
  sections,
  chapters,
}: {
  initial: LessonInitial;
  sections: { id: string; title: string }[];
  chapters: { id: string; title: string }[];
}) {
  const t = useTranslations("teacherCourses.lesson");
  const tc = useTranslations();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [body, setBody] = useState(initial.body);
  const [tab, setTab] = useState<"write" | "preview">("write");
  const [invalid, setInvalid] = useState<string | undefined>();
  const preview = useDeferredValue(body);

  function submit(form: HTMLFormElement) {
    const fd = new FormData(form);
    setInvalid(undefined);
    startTransition(async () => {
      const result = await saveLessonAction({
        lessonId: initial.id,
        courseId: initial.courseId,
        title: String(fd.get("title") ?? ""),
        summary: String(fd.get("summary") ?? ""),
        sectionId: String(fd.get("sectionId") ?? ""),
        chapterId: String(fd.get("chapterId") ?? ""),
        durationMinutes: String(fd.get("durationMinutes") ?? ""),
        published: fd.get("published") === "on",
        freePreview: fd.get("freePreview") === "on",
        body,
        videoUrl: String(fd.get("videoUrl") ?? ""),
      });
      if (result.ok) {
        toast.success(t("saved"));
        router.refresh();
      } else {
        setInvalid(result.field);
        toast.error(result.error === "videoInvalid" ? t("videoInvalid") : t("error"));
      }
    });
  }

  function remove() {
    if (!window.confirm(t("deleteConfirm"))) return;
    startTransition(async () => {
      const result = await deleteLessonAction(initial.courseId, initial.id);
      if (result.ok) {
        toast.success(t("deleted"));
        router.replace(`/dashboard/teacher/courses/${initial.courseId}`);
      } else {
        toast.error(t("error"));
      }
    });
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit(e.currentTarget);
      }}
    >
      <Field id="title" label={t("title")} error={invalid === "title" ? tc("validation.required") : null}>
        {(p) => <Input {...p} name="title" required maxLength={200} defaultValue={initial.title} />}
      </Field>
      <Field id="summary" label={t("summary")} optionalLabel={tc("common.optional")}>
        {(p) => <Textarea {...p} name="summary" maxLength={2000} className="min-h-16" defaultValue={initial.summary ?? ""} />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-3">
        <Field id="sectionId" label={t("section")}>
          {(p) => (
            <NativeSelect {...p} name="sectionId" defaultValue={initial.sectionId ?? ""}>
              <option value="">{t("noSection")}</option>
              {sections.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field id="chapterId" label={t("chapter")}>
          {(p) => (
            <NativeSelect {...p} name="chapterId" defaultValue={initial.chapterId ?? ""}>
              <option value="">{t("noChapter")}</option>
              {chapters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
        <Field id="durationMinutes" label={t("duration")} error={invalid === "durationMinutes" ? tc("validation.required") : null}>
          {(p) => (
            <Input {...p} name="durationMinutes" inputMode="numeric" pattern="[0-9]*" dir="ltr" defaultValue={initial.durationMinutes?.toString() ?? ""} />
          )}
        </Field>
      </div>

      <div className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <label htmlFor="body" className="text-sm font-semibold">
            {t("body")}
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
        <p className="text-sm text-muted-foreground" id="body-hint">
          {t("bodyHint")}
        </p>
        <div className="grid gap-3 lg:grid-cols-2">
          <Textarea
            id="body"
            aria-describedby="body-hint"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={200000}
            dir="auto"
            className={cn("min-h-80 text-[15px] leading-7", tab === "preview" && "max-lg:hidden")}
          />
          <div
            aria-label={t("preview")}
            className={cn("min-h-80 overflow-auto rounded-xl border bg-card px-4 py-3", tab === "write" && "max-lg:hidden")}
          >
            {preview.trim() ? <RichText source={preview} /> : <p className="text-sm text-muted-foreground">{t("previewEmpty")}</p>}
          </div>
        </div>
      </div>

      <Field id="videoUrl" label={t("video")} hint={t("videoHint")} optionalLabel={tc("common.optional")} error={invalid === "videoUrl" ? t("videoInvalid") : null}>
        {(p) => <Input {...p} name="videoUrl" type="url" dir="ltr" placeholder="https://www.youtube.com/watch?v=…" defaultValue={initial.videoUrl} />}
      </Field>

      <div className="flex flex-col gap-3 rounded-2xl border p-4">
        <label className="flex items-center gap-2">
          <input type="checkbox" name="published" defaultChecked={initial.published} className="size-5 accent-[var(--primary)]" />
          <span className="font-medium">{t("published")}</span>
        </label>
        <label className="flex items-start gap-2">
          <input type="checkbox" name="freePreview" defaultChecked={initial.freePreview} className="mt-1 size-5 accent-[var(--primary)]" />
          <span>
            <span className="block font-medium">{t("freePreview")}</span>
            <span className="text-sm text-muted-foreground">{t("freePreviewHint")}</span>
          </span>
        </label>
      </div>

      <div className="sticky bottom-20 z-10 flex flex-wrap items-center gap-2 rounded-2xl border bg-card/95 p-3 backdrop-blur lg:bottom-4">
        <Button type="submit" size="lg" disabled={pending}>
          {pending ? <Spinner /> : null}
          {pending ? tc("common.saving") : tc("common.save")}
        </Button>
        <Button asChild variant="ghost">
          <Link href={`/courses/${initial.courseId}/lessons/${initial.id}`}>
            <ExternalLink aria-hidden />
            {t("open")}
          </Link>
        </Button>
        <Button type="button" variant="ghost" className="ms-auto text-danger" disabled={pending} onClick={remove}>
          <Trash2 aria-hidden />
          {t("delete")}
        </Button>
      </div>
    </form>
  );
}
