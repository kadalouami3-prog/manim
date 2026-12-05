"use client";

import { useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Eye, Pencil, Plus, Trash2, Video } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import {
  addLessonAction,
  addSectionAction,
  deleteSectionAction,
  renameSectionAction,
  reorderLessonsAction,
  reorderSectionsAction,
} from "@/features/courses/actions";
import { Link, useRouter } from "@/i18n/navigation";

export interface OutlineSection {
  id: string;
  title: string;
}
export interface OutlineLesson {
  id: string;
  title: string;
  section_id: string | null;
  status: string;
  is_free_preview: boolean;
  has_video: boolean;
}

function InlineForm({
  label,
  initial = "",
  submitLabel,
  onSubmit,
  onCancel,
}: {
  label: string;
  initial?: string;
  submitLabel: string;
  onSubmit: (value: string) => Promise<void>;
  onCancel: () => void;
}) {
  const t = useTranslations("teacherCourses.editor");
  const [value, setValue] = useState(initial);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!value.trim()) return;
        setBusy(true);
        await onSubmit(value.trim());
        setBusy(false);
      }}
    >
      <Input
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        maxLength={200}
        autoFocus
        className="min-w-0 flex-1 basis-48"
        onKeyDown={(e) => e.key === "Escape" && onCancel()}
      />
      <Button type="submit" disabled={busy || !value.trim()}>
        {busy ? <Spinner /> : null}
        {submitLabel}
      </Button>
      <Button type="button" variant="ghost" onClick={onCancel}>
        {t("cancel")}
      </Button>
    </form>
  );
}

type Adding = { kind: "section" } | { kind: "lesson"; sectionId: string | null } | null;

export function OutlineEditor({ courseId, sections, lessons }: { courseId: string; sections: OutlineSection[]; lessons: OutlineLesson[] }) {
  const t = useTranslations("teacherCourses.editor");
  const router = useRouter();
  const [adding, setAdding] = useState<Adding>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const sectionIds = new Set(sections.map((s) => s.id));
  const unsectioned = lessons.filter((l) => !l.section_id || !sectionIds.has(l.section_id));
  const groups: { section: OutlineSection | null; lessons: OutlineLesson[] }[] = [
    ...sections.map((section) => ({ section, lessons: lessons.filter((l) => l.section_id === section.id) })),
    ...(unsectioned.length > 0 || sections.length === 0 ? [{ section: null, lessons: unsectioned }] : []),
  ];

  function act(fn: () => Promise<{ ok: boolean }>, done?: () => void) {
    startTransition(async () => {
      const result = await fn();
      if (result.ok) {
        done?.();
        router.refresh();
      } else {
        toast.error(t("error"));
      }
    });
  }

  function moveSection(index: number, delta: -1 | 1) {
    const ids = sections.map((s) => s.id);
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    act(() => reorderSectionsAction(courseId, ids));
  }

  function moveLesson(group: OutlineLesson[], sectionId: string | null, index: number, delta: -1 | 1) {
    const ids = group.map((l) => l.id);
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    act(() => reorderLessonsAction(courseId, sectionId, ids));
  }

  async function addLesson(sectionId: string | null, title: string) {
    const result = await addLessonAction(courseId, sectionId, title);
    if (result.ok) {
      setAdding(null);
      router.push(`/dashboard/teacher/courses/${courseId}/lessons/${result.id}`);
    } else {
      toast.error(t("error"));
    }
  }

  return (
    <div className="flex flex-col gap-4" aria-busy={pending}>
      <p className="text-sm text-muted-foreground">{t("outlineHint")}</p>
      {lessons.length === 0 && sections.length === 0 ? <p className="text-sm font-medium">{t("emptyOutline")}</p> : null}

      {groups.map(({ section, lessons: group }) => {
        const sectionId = section?.id ?? null;
        const index = section ? sections.indexOf(section) : -1;
        return (
          <section key={sectionId ?? "none"} className="rounded-2xl border bg-card" aria-label={section?.title ?? t("unsectioned")}>
            <header className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
              {section && renaming === section.id ? (
                <div className="w-full">
                  <InlineForm
                    label={t("sectionTitle")}
                    initial={section.title}
                    submitLabel={t("rename")}
                    onCancel={() => setRenaming(null)}
                    onSubmit={async (value) => {
                      const r = await renameSectionAction(courseId, section.id, value);
                      if (r.ok) {
                        setRenaming(null);
                        router.refresh();
                      } else toast.error(t("error"));
                    }}
                  />
                </div>
              ) : (
                <>
                  <h3 className="min-w-0 flex-1 font-semibold">{section ? section.title : t("unsectioned")}</h3>
                  {section ? (
                    <div className="flex items-center">
                      <Button size="icon" variant="ghost" className="size-9" disabled={pending || index === 0} onClick={() => moveSection(index, -1)} aria-label={`${t("moveUp")}: ${section.title}`}>
                        <ArrowUp aria-hidden />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-9"
                        disabled={pending || index === sections.length - 1}
                        onClick={() => moveSection(index, 1)}
                        aria-label={`${t("moveDown")}: ${section.title}`}
                      >
                        <ArrowDown aria-hidden />
                      </Button>
                      <Button size="icon" variant="ghost" className="size-9" disabled={pending} onClick={() => setRenaming(section.id)} aria-label={`${t("rename")}: ${section.title}`}>
                        <Pencil aria-hidden />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-9 text-danger"
                        disabled={pending}
                        aria-label={`${t("deleteSection")}: ${section.title}`}
                        onClick={() => {
                          if (window.confirm(t("deleteSectionConfirm"))) act(() => deleteSectionAction(courseId, section.id));
                        }}
                      >
                        <Trash2 aria-hidden />
                      </Button>
                    </div>
                  ) : null}
                </>
              )}
            </header>
            {group.length === 0 ? (
              <p className="px-4 py-3 text-sm text-muted-foreground">{t("noLessons")}</p>
            ) : (
              <ol className="divide-y">
                {group.map((lesson, li) => (
                  <li key={lesson.id} className="flex flex-wrap items-center gap-2 px-4 py-2.5">
                    <span className="w-6 text-center text-sm text-muted-foreground">{li + 1}</span>
                    <Link href={`/dashboard/teacher/courses/${courseId}/lessons/${lesson.id}`} className="min-w-0 flex-1 font-medium hover:text-primary hover:underline">
                      {lesson.title}
                    </Link>
                    <span className="flex flex-wrap gap-1">
                      {lesson.status !== "published" ? <Badge variant="warning">{t("lessonDraft")}</Badge> : null}
                      {lesson.is_free_preview ? (
                        <Badge variant="success">
                          <Eye aria-hidden className="size-3" />
                          {t("freePreview")}
                        </Badge>
                      ) : null}
                      {lesson.has_video ? (
                        <Badge variant="outline">
                          <Video aria-hidden className="size-3" />
                          {t("video")}
                        </Badge>
                      ) : null}
                    </span>
                    <span className="flex items-center">
                      <Button size="icon" variant="ghost" className="size-9" disabled={pending || li === 0} onClick={() => moveLesson(group, sectionId, li, -1)} aria-label={`${t("moveUp")}: ${lesson.title}`}>
                        <ArrowUp aria-hidden />
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-9"
                        disabled={pending || li === group.length - 1}
                        onClick={() => moveLesson(group, sectionId, li, 1)}
                        aria-label={`${t("moveDown")}: ${lesson.title}`}
                      >
                        <ArrowDown aria-hidden />
                      </Button>
                    </span>
                  </li>
                ))}
              </ol>
            )}
            <div className="border-t px-4 py-3">
              {adding?.kind === "lesson" && adding.sectionId === sectionId ? (
                <InlineForm label={t("lessonTitle")} submitLabel={t("add")} onCancel={() => setAdding(null)} onSubmit={(value) => addLesson(sectionId, value)} />
              ) : (
                <Button variant="ghost" size="sm" onClick={() => setAdding({ kind: "lesson", sectionId })}>
                  <Plus aria-hidden />
                  {t("addLesson")}
                </Button>
              )}
            </div>
          </section>
        );
      })}

      {adding?.kind === "section" ? (
        <InlineForm
          label={t("sectionTitle")}
          submitLabel={t("add")}
          onCancel={() => setAdding(null)}
          onSubmit={async (value) => {
            const r = await addSectionAction(courseId, value);
            if (r.ok) {
              setAdding(null);
              router.refresh();
            } else toast.error(t("error"));
          }}
        />
      ) : (
        <Button variant="outline" className="self-start" onClick={() => setAdding({ kind: "section" })}>
          <Plus aria-hidden />
          {t("addSection")}
        </Button>
      )}
    </div>
  );
}
