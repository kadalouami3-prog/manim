"use client";

import { useState, useTransition } from "react";
import { ArrowDown, ArrowUp, EyeOff, ListTree, Pencil, Plus, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { deleteChapterAction, reorderChaptersAction, saveChapterAction } from "@/features/curriculum/actions";
import { useRouter } from "@/i18n/navigation";
import type { StreamRow } from "@/lib/data/public";
import { localized } from "@/lib/utils";

export interface ChapterItem {
  id: string;
  title_ar: string;
  title_fr: string | null;
  title_en: string | null;
  description: string | null;
  is_published: boolean;
  streamIds: string[];
}

export function ChapterEditor({
  levelId,
  subjectId,
  chapters,
  streams,
}: {
  levelId: string;
  subjectId: string;
  chapters: ChapterItem[];
  streams: StreamRow[];
}) {
  const t = useTranslations("curriculum");
  const locale = useLocale();
  const router = useRouter();
  const [editing, setEditing] = useState<ChapterItem | "new" | null>(null);
  const [pending, startTransition] = useTransition();

  function move(index: number, delta: -1 | 1) {
    const ids = chapters.map((c) => c.id);
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    startTransition(async () => {
      const result = await reorderChaptersAction({ levelId, subjectId, ids });
      if (result.ok) router.refresh();
      else toast.error(t("error"));
    });
  }

  function remove(chapter: ChapterItem) {
    if (!window.confirm(t("deleteConfirm"))) return;
    startTransition(async () => {
      const result = await deleteChapterAction(chapter.id);
      if (result.ok) {
        toast.success(t("deleted"));
        router.refresh();
      } else {
        toast.error(t(result.error === "deleteBlocked" ? "deleteBlocked" : "error"));
      }
    });
  }

  const streamName = (id: string) => {
    const s = streams.find((x) => x.id === id);
    return s ? localized(s, "name", locale) : "";
  };

  return (
    <section aria-labelledby="chapters-heading" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="chapters-heading" className="text-lg font-semibold">
          {t("chapters")} <span className="text-sm font-normal text-muted-foreground">({t("count", { count: chapters.length })})</span>
        </h2>
        <Button onClick={() => setEditing("new")}>
          <Plus aria-hidden />
          {t("add")}
        </Button>
      </div>

      {chapters.length === 0 ? (
        <EmptyState className="bg-card" icon={ListTree} title={t("empty")} />
      ) : (
        <ol className="flex flex-col gap-2" aria-busy={pending}>
          {chapters.map((chapter, index) => (
            <li key={chapter.id} className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card px-4 py-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-ink-50 text-sm font-semibold text-ink-800 dark:bg-ink-900/60 dark:text-ink-100">
                {index + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-medium">{localized(chapter, "title", locale)}</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {!chapter.is_published ? (
                    <Badge variant="warning">
                      <EyeOff aria-hidden className="size-3" />
                      {t("hidden")}
                    </Badge>
                  ) : null}
                  {streams.length > 0
                    ? chapter.streamIds.length === 0
                      ? <Badge variant="outline">{t("allStreams")}</Badge>
                      : chapter.streamIds.map((id) => (
                          <Badge key={id} variant="outline">
                            {streamName(id)}
                          </Badge>
                        ))
                    : null}
                </div>
              </div>
              <div className="flex items-center gap-1">
                <Button size="icon" variant="ghost" className="size-9" disabled={pending || index === 0} onClick={() => move(index, -1)} aria-label={t("moveUp")}>
                  <ArrowUp aria-hidden />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-9"
                  disabled={pending || index === chapters.length - 1}
                  onClick={() => move(index, 1)}
                  aria-label={t("moveDown")}
                >
                  <ArrowDown aria-hidden />
                </Button>
                <Button size="icon" variant="ghost" className="size-9" disabled={pending} onClick={() => setEditing(chapter)} aria-label={`${t("edit")}: ${chapter.title_ar}`}>
                  <Pencil aria-hidden />
                </Button>
                <Button
                  size="icon"
                  variant="ghost"
                  className="size-9 text-danger"
                  disabled={pending}
                  onClick={() => remove(chapter)}
                  aria-label={`${t("delete")}: ${chapter.title_ar}`}
                >
                  <Trash2 aria-hidden />
                </Button>
              </div>
            </li>
          ))}
        </ol>
      )}

      <Modal open={editing !== null} onOpenChange={(open) => !open && setEditing(null)} title={editing === "new" ? t("add") : t("edit")}>
        {editing !== null ? (
          <ChapterForm
            key={editing === "new" ? "new" : editing.id}
            levelId={levelId}
            subjectId={subjectId}
            chapter={editing === "new" ? null : editing}
            streams={streams}
            onDone={() => {
              setEditing(null);
              router.refresh();
            }}
          />
        ) : null}
      </Modal>
    </section>
  );
}

function ChapterForm({
  levelId,
  subjectId,
  chapter,
  streams,
  onDone,
}: {
  levelId: string;
  subjectId: string;
  chapter: ChapterItem | null;
  streams: StreamRow[];
  onDone: () => void;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const [pending, startTransition] = useTransition();
  const [invalid, setInvalid] = useState<string | undefined>();

  function submit(form: HTMLFormElement) {
    const fd = new FormData(form);
    startTransition(async () => {
      const result = await saveChapterAction({
        id: chapter?.id,
        levelId,
        subjectId,
        titleAr: String(fd.get("titleAr") ?? ""),
        titleFr: String(fd.get("titleFr") ?? ""),
        titleEn: String(fd.get("titleEn") ?? ""),
        description: String(fd.get("description") ?? ""),
        isPublished: fd.get("isPublished") === "on",
        streamIds: fd.getAll("streamIds").map(String),
      });
      if (result.ok) {
        toast.success(t("curriculum.saved"));
        onDone();
      } else if (result.error === "invalid") {
        setInvalid(result.field);
      } else {
        toast.error(t("curriculum.error"));
      }
    });
  }

  return (
    <form
      method="post"
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit(e.currentTarget);
      }}
    >
      <Field id="titleAr" label={t("curriculum.titleAr")} error={invalid === "titleAr" ? t("validation.nameMin") : null}>
        {(p) => <Input {...p} name="titleAr" dir="rtl" lang="ar" required minLength={2} maxLength={200} defaultValue={chapter?.title_ar ?? ""} />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="titleFr" label={t("curriculum.titleFr")} optionalLabel={t("common.optional")}>
          {(p) => <Input {...p} name="titleFr" dir="ltr" lang="fr" maxLength={200} defaultValue={chapter?.title_fr ?? ""} />}
        </Field>
        <Field id="titleEn" label={t("curriculum.titleEn")} optionalLabel={t("common.optional")}>
          {(p) => <Input {...p} name="titleEn" dir="ltr" lang="en" maxLength={200} defaultValue={chapter?.title_en ?? ""} />}
        </Field>
      </div>
      <Field id="description" label={t("curriculum.description")} optionalLabel={t("common.optional")} error={invalid === "description" ? t("validation.tooLong") : null}>
        {(p) => <Textarea {...p} name="description" maxLength={5000} className="min-h-24" defaultValue={chapter?.description ?? ""} />}
      </Field>
      {streams.length > 0 ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm font-semibold">{t("curriculum.streams")}</legend>
          <p className="text-sm text-muted-foreground">{t("curriculum.streamsHint")}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {streams.map((s) => (
              <label key={s.id} className="flex items-center gap-2 rounded-xl border px-3 py-2">
                <input type="checkbox" name="streamIds" value={s.id} defaultChecked={chapter?.streamIds.includes(s.id)} className="size-4 accent-[var(--primary)]" />
                <span className="text-sm">{localized(s, "name", locale)}</span>
              </label>
            ))}
          </div>
          {invalid === "streamIds" ? <p className="text-sm text-danger">{t("validation.stream")}</p> : null}
        </fieldset>
      ) : null}
      <label className="flex items-center gap-2">
        <input type="checkbox" name="isPublished" defaultChecked={chapter?.is_published ?? true} className="size-5 accent-[var(--primary)]" />
        <span className="font-medium">{t("curriculum.published")}</span>
      </label>
      <Button type="submit" size="lg" disabled={pending} className="self-start">
        {pending ? <Spinner /> : null}
        {pending ? t("common.saving") : t("common.save")}
      </Button>
    </form>
  );
}
