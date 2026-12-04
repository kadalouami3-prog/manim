import { Suspense } from "react";
import type { Metadata } from "next";
import { BookOpen, Search } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { CourseCard, CourseGridSkeleton } from "@/components/courses/course-card";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, NativeSelect } from "@/components/ui/input";
import { getCatalog } from "@/lib/data/courses";
import { getCurriculum, type Curriculum } from "@/lib/data/public";
import { localized } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("catalog");
  return { title: t("title"), description: t("subtitle") };
}

type SearchParams = Record<string, string | string[] | undefined>;

export default async function CatalogPage({ searchParams }: PageProps<"/[locale]/courses">) {
  const t = await getTranslations("catalog");
  return (
    <div className="mx-auto max-w-[1240px] px-4 py-10 sm:px-6 sm:py-14">
      <header className="mb-8 max-w-2xl">
        <h1 className="text-3xl font-bold sm:text-4xl">{t("title")}</h1>
        <p className="mt-2 text-muted-foreground sm:text-lg">{t("subtitle")}</p>
      </header>
      <Suspense fallback={<CourseGridSkeleton />}>
        <Catalog searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Catalog({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const [t, locale, sp, curriculum] = await Promise.all([getTranslations("catalog"), getLocale(), searchParams, getCurriculum()]);
  const q = typeof sp.q === "string" ? sp.q.slice(0, 100) : "";
  const level = curriculum?.levels.find((l) => l.code === sp.level);
  const subject = curriculum?.subjects.find((s) => s.code === sp.subject);
  const courses = await getCatalog({ levelId: level?.id, subjectId: subject?.id, q });

  return (
    <>
      <CatalogFilters curriculum={curriculum} q={q} level={level?.code} subject={subject?.code} />
      {courses === null ? (
        <Alert variant="danger">{t("unavailable")}</Alert>
      ) : (
        <>
          <p className="mb-4 text-sm text-muted-foreground" aria-live="polite">
            {t("results", { count: courses.length })}
          </p>
          {courses.length === 0 ? (
            <EmptyState className="bg-card" icon={BookOpen} title={t("empty")}>
              {t("emptyHint")}
            </EmptyState>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {courses.map((course) => {
                const l = curriculum?.levels.find((x) => x.id === course.level_id);
                const s = curriculum?.subjects.find((x) => x.id === course.subject_id);
                return (
                  <li key={course.id}>
                    <CourseCard course={course} levelName={l ? localized(l, "name", locale) : ""} subjectName={s ? localized(s, "name", locale) : ""} />
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </>
  );
}

async function CatalogFilters({ curriculum, q, level, subject }: { curriculum: Curriculum | null; q: string; level?: string; subject?: string }) {
  const [t, tc, locale] = await Promise.all([getTranslations("catalog"), getTranslations("cycles"), getLocale()]);
  return (
    <form method="get" role="search" className="mb-6 grid gap-2 rounded-2xl border bg-card p-3 sm:grid-cols-[1fr_auto_auto_auto]">
      <Input name="q" type="search" defaultValue={q} placeholder={t("search")} aria-label={t("search")} maxLength={100} />
      <NativeSelect name="level" defaultValue={level ?? ""} aria-label={t("allLevels")}>
        <option value="">{t("allLevels")}</option>
        {(["middle", "secondary"] as const).map((cycle) => (
          <optgroup key={cycle} label={tc(cycle)}>
            {(curriculum?.levels ?? [])
              .filter((l) => l.cycle === cycle)
              .map((l) => (
                <option key={l.id} value={l.code}>
                  {localized(l, "name", locale)}
                </option>
              ))}
          </optgroup>
        ))}
      </NativeSelect>
      <NativeSelect name="subject" defaultValue={subject ?? ""} aria-label={t("allSubjects")}>
        <option value="">{t("allSubjects")}</option>
        {(curriculum?.subjects ?? []).map((s) => (
          <option key={s.id} value={s.code}>
            {localized(s, "name", locale)}
          </option>
        ))}
      </NativeSelect>
      <Button type="submit" size="lg">
        <Search aria-hidden />
        {t("filter")}
      </Button>
    </form>
  );
}
