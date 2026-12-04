import type { Metadata } from "next";
import { BookOpen, FilePen, Globe, Plus, Presentation, Users } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader, StatCard } from "@/components/dashboard/page-header";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Link } from "@/i18n/navigation";
import { requireArea } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatNumber } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("dashboard.teacher");
  return { title: t("title") };
}

export default async function TeacherDashboard() {
  const viewer = await requireArea("teacher");
  const t = await getTranslations("dashboard.teacher");
  const tc = await getTranslations();
  const locale = await getLocale();
  const supabase = await createClient();

  const { data: courses } = await supabase.from("courses").select("id, status").eq("teacher_id", viewer.id);
  const list = courses ?? [];
  const ids = list.map((c) => c.id);
  const { count: students } = ids.length
    ? await supabase.from("enrollments").select("student_id", { count: "exact", head: true }).in("course_id", ids).eq("status", "active")
    : { count: 0 };

  const n = (v: number) => formatNumber(locale, v);
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={t("courses")} value={n(list.length)} icon={<BookOpen aria-hidden />} />
        <StatCard label={t("published")} value={n(list.filter((c) => c.status === "published").length)} icon={<Globe aria-hidden />} tone="flag" />
        <StatCard label={t("drafts")} value={n(list.filter((c) => c.status === "draft").length)} icon={<FilePen aria-hidden />} tone="warning" />
        <StatCard label={t("students")} value={n(students ?? 0)} icon={<Users aria-hidden />} tone="margin" />
      </div>
      {list.length === 0 ? (
        <EmptyState
          className="mt-6 bg-card"
          icon={Presentation}
          title={t("emptyTitle")}
          action={
            <Button asChild>
              <Link href="/dashboard/teacher/courses/new">
                <Plus aria-hidden />
                {tc("teacherCourses.new")}
              </Link>
            </Button>
          }
        >
          {t("emptyText")}
        </EmptyState>
      ) : null}
    </>
  );
}
