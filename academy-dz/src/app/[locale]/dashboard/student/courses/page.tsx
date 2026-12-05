import type { Metadata } from "next";
import { BookOpen } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Link } from "@/i18n/navigation";
import { requireArea } from "@/lib/auth/session";
import { getCurriculum } from "@/lib/data/public";
import { coverUrl } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";
import { formatNumber, localized } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("studentCourses");
  return { title: t("title") };
}

export default async function StudentCoursesPage() {
  const viewer = await requireArea("student");
  const t = await getTranslations();
  const locale = await getLocale();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("enrollments")
    .select("course_id, enrolled_at, course:courses!inner(id, title, cover_path, level_id, subject_id, lessons(count))")
    .eq("student_id", viewer.id)
    .eq("status", "active")
    .order("enrolled_at", { ascending: false });
  const rows = (data ?? []) as unknown as {
    course_id: string;
    course: { id: string; title: string; cover_path: string | null; level_id: string; subject_id: string; lessons: { count: number }[] };
  }[];
  const [{ data: progress }, curriculum] = await Promise.all([
    rows.length
      ? supabase.from("lesson_progress").select("course_id").eq("student_id", viewer.id).eq("status", "completed").in("course_id", rows.map((r) => r.course_id))
      : Promise.resolve({ data: [] as { course_id: string }[] }),
    getCurriculum(),
  ]);
  const doneBy = new Map<string, number>();
  for (const p of progress ?? []) doneBy.set(p.course_id, (doneBy.get(p.course_id) ?? 0) + 1);

  return (
    <>
      <PageHeader
        title={t("studentCourses.title")}
        subtitle={t("studentCourses.subtitle")}
        actions={
          <Button asChild variant="outline">
            <Link href="/courses">{t("studentCourses.browse")}</Link>
          </Button>
        }
      />
      {error ? <Alert variant="danger">{t("errors.genericText")}</Alert> : null}
      {rows.length === 0 && !error ? (
        <EmptyState
          className="bg-card"
          icon={BookOpen}
          title={t("studentCourses.empty")}
          action={
            <Button asChild>
              <Link href="/courses">{t("studentCourses.browse")}</Link>
            </Button>
          }
        >
          {t("studentCourses.emptyText")}
        </EmptyState>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map(({ course }) => {
            const total = course.lessons?.[0]?.count ?? 0;
            const done = Math.min(doneBy.get(course.id) ?? 0, total);
            const pct = total ? Math.round((done / total) * 100) : 0;
            const cover = coverUrl(course.cover_path);
            const level = curriculum?.levels.find((l) => l.id === course.level_id);
            const subject = curriculum?.subjects.find((s) => s.id === course.subject_id);
            return (
              <li key={course.id}>
                <Link href={`/courses/${course.id}`} className="group flex h-full flex-col overflow-hidden rounded-2xl border bg-card hover:border-primary">
                  <div className="aspect-[16/7] bg-notebook">
                    {cover ? (
                      // eslint-disable-next-line @next/next/no-img-element -- public storage image
                      <img src={cover} alt="" className="size-full object-cover" loading="lazy" />
                    ) : null}
                  </div>
                  <div className="flex flex-1 flex-col gap-2 p-4">
                    <p className="text-xs text-muted-foreground">
                      {[level && localized(level, "name", locale), subject && localized(subject, "name", locale)].filter(Boolean).join(" · ")}
                    </p>
                    <p className="font-semibold group-hover:text-primary">{course.title}</p>
                    <div className="mt-auto pt-2">
                      <div className="h-2 overflow-hidden rounded-full bg-surface" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={course.title}>
                        <div className="h-full rounded-full bg-success" style={{ width: `${pct}%` }} />
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {t("studentCourses.progress", { done: formatNumber(locale, done), total: formatNumber(locale, total) })}
                      </p>
                    </div>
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
