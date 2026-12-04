import type { Metadata } from "next";
import { BookOpen, Plus } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { STATUS_VARIANT } from "@/components/courses/status";
import { PageHeader } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Link } from "@/i18n/navigation";
import { requireArea } from "@/lib/auth/session";
import { getCurriculum } from "@/lib/data/public";
import { coverUrl } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";
import { formatDate, localized } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("teacherCourses");
  return { title: t("title") };
}

export default async function TeacherCoursesPage() {
  const viewer = await requireArea("teacher");
  const t = await getTranslations();
  const locale = await getLocale();
  const supabase = await createClient();
  const [{ data, error }, curriculum] = await Promise.all([
    supabase
      .from("courses")
      .select("id, title, status, cover_path, level_id, subject_id, updated_at, lessons(count)")
      .eq("teacher_id", viewer.id)
      .order("updated_at", { ascending: false }),
    getCurriculum(),
  ]);
  const courses = data ?? [];
  const levelName = (id: string) => {
    const l = curriculum?.levels.find((x) => x.id === id);
    return l ? localized(l, "name", locale) : "";
  };
  const subjectName = (id: string) => {
    const s = curriculum?.subjects.find((x) => x.id === id);
    return s ? localized(s, "name", locale) : "";
  };

  return (
    <>
      <PageHeader
        title={t("teacherCourses.title")}
        subtitle={t("teacherCourses.subtitle")}
        actions={
          <Button asChild>
            <Link href="/dashboard/teacher/courses/new">
              <Plus aria-hidden />
              {t("teacherCourses.new")}
            </Link>
          </Button>
        }
      />
      {error ? <Alert variant="danger">{t("errors.genericText")}</Alert> : null}
      {courses.length === 0 && !error ? (
        <EmptyState className="bg-card" icon={BookOpen} title={t("teacherCourses.empty")}>
          {t("teacherCourses.emptyText")}
        </EmptyState>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {courses.map((course) => {
            const cover = coverUrl(course.cover_path);
            const lessonCount = (course.lessons as unknown as { count: number }[])?.[0]?.count ?? 0;
            const status = course.status as keyof typeof STATUS_VARIANT;
            return (
              <li key={course.id}>
                <Link href={`/dashboard/teacher/courses/${course.id}`} className="group flex h-full flex-col overflow-hidden rounded-2xl border bg-card hover:border-primary">
                  <div className="aspect-video bg-notebook">
                    {cover ? (
                      // eslint-disable-next-line @next/next/no-img-element -- public storage image
                      <img src={cover} alt="" className="size-full object-cover" loading="lazy" />
                    ) : null}
                  </div>
                  <div className="flex flex-1 flex-col gap-2 p-4">
                    <div className="flex flex-wrap gap-1.5">
                      <Badge variant={STATUS_VARIANT[status]}>{t(`courses.status.${status}`)}</Badge>
                      <Badge variant="outline">{levelName(course.level_id)}</Badge>
                      <Badge variant="outline">{subjectName(course.subject_id)}</Badge>
                    </div>
                    <p className="font-semibold group-hover:text-primary">{course.title}</p>
                    <p className="mt-auto text-xs text-muted-foreground">
                      {t("courses.lessonsCount", { count: lessonCount })} · {t("teacherCourses.updated", { date: formatDate(locale, course.updated_at) })}
                    </p>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
