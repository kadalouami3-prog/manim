import type { Metadata } from "next";
import { BarChart3, BookOpen, FileClock, GraduationCap, Presentation, Users } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader, StatCard } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { requireArea } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { getSystemHealth } from "@/lib/system-health";
import { formatDate, formatNumber } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("dashboard.admin");
  return { title: t("title") };
}

export default async function AdminDashboard() {
  await requireArea("admin");
  const t = await getTranslations();
  const locale = await getLocale();
  const supabase = await createClient();
  const head = { count: "exact" as const, head: true };

  // Every number below is a live COUNT from the database (no placeholder statistics).
  const [users, students, teachers, courses, pending, recent, health] = await Promise.all([
    supabase.from("profiles").select("id", head),
    supabase.from("user_roles").select("user_id", head).eq("role", "student"),
    supabase.from("user_roles").select("user_id", head).eq("role", "teacher"),
    supabase.from("courses").select("id", head),
    supabase.from("teacher_applications").select("id", head).eq("status", "pending"),
    supabase
      .from("profiles")
      .select("id, full_name, email, status, created_at, user_roles!user_roles_user_id_fkey(role)")
      .order("created_at", { ascending: false })
      .limit(8),
    getSystemHealth(),
  ]);

  const n = (v: number | null) => formatNumber(locale, v ?? 0);
  const failed = [users, students, teachers, courses, pending].some((r) => r.error);
  return (
    <>
      <PageHeader title={t("dashboard.admin.title")} subtitle={t("dashboard.admin.subtitle")} />
      {failed ? (
        <Alert variant="danger" className="mb-4">
          {t("errors.genericText")}
        </Alert>
      ) : null}
      {health.problems > 0 ? (
        <Alert variant="danger" className="mb-4" data-testid="system-alert">
          <p>{t("dashboard.admin.systemAlert", { count: health.problems })}</p>
          <Link href="/dashboard/admin/system" className="font-semibold underline underline-offset-4">
            {t("dashboard.admin.systemOpen")}
          </Link>
        </Alert>
      ) : null}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard label={t("dashboard.admin.totalUsers")} value={n(users.count)} icon={<Users aria-hidden />} />
        <StatCard label={t("dashboard.admin.students")} value={n(students.count)} icon={<GraduationCap aria-hidden />} tone="flag" />
        <StatCard label={t("dashboard.admin.teachers")} value={n(teachers.count)} icon={<Presentation aria-hidden />} />
        <StatCard label={t("dashboard.admin.courses")} value={n(courses.count)} icon={<BookOpen aria-hidden />} tone="warning" />
        <StatCard label={t("dashboard.admin.pendingApplications")} value={n(pending.count)} icon={<FileClock aria-hidden />} tone="margin" />
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        {(pending.count ?? 0) > 0 ? (
          <Button asChild>
            <Link href="/dashboard/admin/applications">{t("dashboard.nav.applications")}</Link>
          </Button>
        ) : null}
        <Button asChild variant="outline">
          <Link href="/dashboard/content/analytics">
            <BarChart3 aria-hidden />
            {t("dashboard.admin.viewAnalytics")}
          </Link>
        </Button>
      </div>

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>{t("dashboard.admin.recent")}</CardTitle>
        </CardHeader>
        <CardContent>
          {recent.error ? (
            <Alert variant="danger">{t("errors.genericText")}</Alert>
          ) : recent.data && recent.data.length > 0 ? (
            <ul className="divide-y">
              {recent.data.map((p) => {
                const roles = (p.user_roles as { role: string }[] | null) ?? [];
                return (
                  <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{p.full_name || "—"}</p>
                      <p className="truncate text-sm text-muted-foreground" dir="ltr">
                        {p.email}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {roles.map((r) => (
                        <Badge key={r.role}>{t(`roles.${r.role}`)}</Badge>
                      ))}
                      {roles.length === 0 ? <Badge variant="warning">{t("dashboard.pending.statuses.pending")}</Badge> : null}
                      {p.status === "suspended" ? <Badge variant="danger">{t("errors.suspendedTitle")}</Badge> : null}
                      <span className="text-xs text-muted-foreground">
                        {t("dashboard.admin.joined", { date: formatDate(locale, p.created_at) })}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-muted-foreground">{t("dashboard.admin.noRecent")}</p>
          )}
        </CardContent>
      </Card>
    </>
  );
}
