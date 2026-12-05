"use client";

import { useMemo } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Field } from "@/components/ui/field";
import { NativeSelect } from "@/components/ui/input";
import type { Curriculum } from "@/lib/data/public";
import { localized } from "@/lib/utils";

export interface ChapterOption {
  id: string;
  level_id: string;
  subject_id: string;
  title: string;
}
export interface CourseOption {
  id: string;
  title: string;
  level_id: string;
  subject_id: string;
}
export interface Scope {
  levelId: string;
  subjectId: string;
  chapterId: string;
  courseId?: string;
}

/**
 * Level → subject → chapter (→ course) pickers. Subjects are limited to those
 * taught at the level; chapters and courses to the chosen level and subject.
 * Inputs carry `name`s so the fields also work inside plain forms.
 */
export function ScopeFields({
  curriculum,
  chapters,
  courses,
  value,
  onChange,
  errorField,
  errorText,
}: {
  curriculum: Curriculum;
  chapters: ChapterOption[];
  courses?: CourseOption[];
  value: Scope;
  onChange: (scope: Scope) => void;
  errorField?: string;
  errorText?: string;
}) {
  const t = useTranslations("assess.scope");
  const tc = useTranslations();
  const locale = useLocale();

  const subjects = useMemo(() => {
    const ids = new Set(curriculum.levelSubjects.filter((ls) => ls.level_id === value.levelId).map((ls) => ls.subject_id));
    return curriculum.subjects.filter((s) => ids.has(s.id));
  }, [curriculum, value.levelId]);
  const chapterList = chapters.filter((c) => c.level_id === value.levelId && c.subject_id === value.subjectId);
  const courseList = (courses ?? []).filter((c) => c.level_id === value.levelId && c.subject_id === value.subjectId);
  const err = (field: string) => (errorField === field ? (errorText ?? tc("validation.required")) : null);

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field id="levelId" label={t("level")} error={err("levelId")}>
        {(p) => (
          <NativeSelect
            {...p}
            name="levelId"
            required
            value={value.levelId}
            onChange={(e) => onChange({ levelId: e.target.value, subjectId: "", chapterId: "", courseId: "" })}
          >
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
      <Field id="subjectId" label={t("subject")} error={err("subjectId")}>
        {(p) => (
          <NativeSelect
            {...p}
            name="subjectId"
            required
            value={value.subjectId}
            onChange={(e) => onChange({ ...value, subjectId: e.target.value, chapterId: "", courseId: "" })}
          >
            <option value="">{tc("common.select")}</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {localized(s, "name", locale)}
              </option>
            ))}
          </NativeSelect>
        )}
      </Field>
      <Field id="chapterId" label={t("chapter")} optionalLabel={tc("common.optional")}>
        {(p) => (
          <NativeSelect {...p} name="chapterId" value={value.chapterId} onChange={(e) => onChange({ ...value, chapterId: e.target.value })}>
            <option value="">{t("noChapter")}</option>
            {chapterList.map((c) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </NativeSelect>
        )}
      </Field>
      {courses ? (
        <Field id="courseId" label={t("course")} hint={t("courseHint")} optionalLabel={tc("common.optional")} error={err("courseId")}>
          {(p) => (
            <NativeSelect {...p} name="courseId" value={value.courseId ?? ""} onChange={(e) => onChange({ ...value, courseId: e.target.value })}>
              <option value="">{t("noCourse")}</option>
              {courseList.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </NativeSelect>
          )}
        </Field>
      ) : null}
    </div>
  );
}
