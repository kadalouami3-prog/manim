import type { Metadata } from "next";
import { BarChart3 } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { BarList, ColumnChart, Delta, KpiTile, percentChange } from "@/components/analytics/charts";
import { DataTable, PeriodFilter } from "@/components/analytics/period-filter";
import { PageHeader } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Link } from "@/i18n/navigation";
import { requireArea } from "@/lib/auth/session";
import { bucketLabels, parsePeriod, toColumns, type FunnelRow, type TeacherAnalytics } from "@/lib/data/analytics";
import { createClient } from "@/lib/supabase/server";
import { formatNumber } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("analytics");
  return { title: t("teacherTitle") };
}

const UUID = /^[0-9a-f-]{36}$/i;

export default async function TeacherAnalyticsPage({ searchParams }: PageProps<"/[locale]/dashboard/teacher/analytics">) {
  await requireArea("teacher");
  const sp = await searchParams;
  const days = parsePeriod(sp.days);
  const courseParam = typeof sp.course === "string" && UUID.test(sp.course) ? sp.course : null;
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("teacher_analytics", { _days: days });
  const a = data as TeacherAnalytics | null;
  const selected = a?.courses.find((c) => c.id === courseParam) ?? null;
  const funnel = selected ? ((await supabase.rpc("course_lesson_funnel", { _course_id: selected.id })).data as FunnelRow[] | null) : null;

  const n = (v: number | null | undefined) => formatNumber(locale, Number(v ?? 0));
  const pct = (v: number | null | undefined) => (v === null || v === undefined ? "—" : `${n(v)}٪`);
  const vsPrev = (p: string) => t("analytics.vsPrevious", { pct: p });
  const weekOf = (date: string) => t("analytics.weekOf", { date });

  if (error || !a) {
    return (
      <>
        <PageHeader title={t("analytics.teacherTitle")} subtitle={t("analytics.teacherSubtitle")} />
        <Alert variant="danger">{t("errors.genericText")}</Alert>
      </>
    );
  }

  const tt = a.totals;
  const charts = [
    { key: "enrollments", title: t("analytics.charts.enrollments"), total: n(tt.new_enrollments), points: toColumns(a.series, (p) => p.enrollments, { locale, bucket: a.bucket, weekOf }) },
    { key: "lessons", title: t("analytics.charts.lessons"), total: n(tt.lessons), points: toColumns(a.series, (p) => p.lessons, { locale, bucket: a.bucket, weekOf }) },
  ];

  return (
    <>
      <PageHeader title={t("analytics.teacherTitle")} subtitle={t("analytics.teacherSubtitle")} />
      <PeriodFilter days={days} basePath="/dashboard/teacher/analytics" extra={selected ? { course: selected.id } : undefined} />
      {a.courses.length === 0 ? (
        <EmptyState
          icon={BarChart3}
          title={t("analytics.noCourses")}
          action={
            <Button asChild>
              <Link href="/dashboard/teacher/courses/new">{t("analytics.createCourse")}</Link>
            </Button>
          }
        >
          {t("analytics.noCoursesText")}
        </EmptyState>
      ) : (
        <div className="flex flex-col gap-6">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            <KpiTile label={t("analytics.kpi.students")} value={n(tt.students)} />
            <KpiTile label={t("analytics.kpi.enrollments")} value={n(tt.new_enrollments)}>
              <Delta change={percentChange(tt.new_enrollments, tt.new_enrollments_prev)} label={vsPrev} />
            </KpiTile>
            <KpiTile label={t("analytics.kpi.lessons")} value={n(tt.lessons)}>
              <Delta change={percentChange(tt.lessons, tt.lessons_prev)} label={vsPrev} />
            </KpiTile>
            <KpiTile label={t("analytics.kpi.exams")} value={n(tt.exams)}>
              <Delta change={percentChange(tt.exams, tt.exams_prev)} label={vsPrev} />
            </KpiTile>
            <KpiTile label={t("analytics.kpi.avgScore")} value={pct(tt.avg_score)} />
            <KpiTile label={t("analytics.kpi.toGrade")} value={n(tt.to_grade)} />
          </div>

          <section aria-labelledby="trends-heading">
            <h2 id="trends-heading" className="mb-3 text-lg font-semibold">
              {a.bucket === "week" ? t("analytics.trendsWeekly") : t("analytics.trendsDaily")}
            </h2>
            <div className="grid gap-4 lg:grid-cols-2">
              {charts.map((c) => (
                <Card key={c.key}>
                  <CardHeader className="pb-2">
                    <CardTitle className="flex flex-wrap items-baseline justify-between gap-2 text-base">
                      <span>{c.title}</span>
                      <span className="text-sm font-normal text-muted-foreground">{t("analytics.periodTotal", { value: c.total })}</span>
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <ColumnChart points={c.points} label={c.title} maxLabel={(m) => n(m)} />
                  </CardContent>
                </Card>
              ))}
            </div>
            <DataTable
              summary={t("analytics.tableView")}
              headers={[t("analytics.table.period"), ...charts.map((c) => c.title)]}
              rows={a.series.map((p) => ({
                key: p.start,
                cells: [bucketLabels(locale, p.start, a.bucket, weekOf).long, n(p.enrollments), n(p.lessons)],
              }))}
            />
          </section>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t("analytics.myCourses")}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="relative overflow-x-auto">
                <table className="w-full min-w-[44rem] text-sm">
                  <thead className="text-muted-foreground">
                    <tr className="border-b">
                      <th scope="col" className="py-2 text-start font-medium">{t("analytics.table.course")}</th>
                      <th scope="col" className="py-2 text-end font-medium">{t("analytics.table.activeStudents")}</th>
                      <th scope="col" className="py-2 text-end font-medium">{t("analytics.table.avgProgress")}</th>
                      <th scope="col" className="py-2 text-end font-medium">{t("analytics.table.finished")}</th>
                      <th scope="col" className="py-2 text-end font-medium">{t("analytics.table.newEnrollments")}</th>
                      <th scope="col" className="py-2 text-end font-medium">{t("analytics.table.exams")}</th>
                      <th scope="col" className="py-2 text-end font-medium">{t("analytics.table.avgScore")}</th>
                      <th scope="col" className="py-2 text-end font-medium">
                        <span className="sr-only">{t("analytics.lessonDetails")}</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {a.courses.map((c) => (
                      <tr key={c.id} className="border-b last:border-0" aria-current={c.id === selected?.id ? "true" : undefined}>
                        <td className="py-2.5">
                          <Link href={`/dashboard/teacher/courses/${c.id}`} className="font-medium hover:text-primary">
                            {c.title}
                          </Link>
                          {c.status !== "published" ? (
                            <Badge variant="outline" className="ms-2">
                              {t(`courses.status.${c.status}`)}
                            </Badge>
                          ) : null}
                          {c.to_grade > 0 ? <span className="block text-xs text-warning">{t("analytics.toGradeCount", { count: c.to_grade })}</span> : null}
                        </td>
                        <td className="py-2.5 text-end tabular-nums">{n(c.students)}</td>
                        <td className="py-2.5 text-end tabular-nums">{pct(c.avg_progress)}</td>
                        <td className="py-2.5 text-end tabular-nums">{n(c.finished)}</td>
                        <td className="py-2.5 text-end tabular-nums">{n(c.new_enrollments)}</td>
                        <td className="py-2.5 text-end tabular-nums">{n(c.exams_submitted)}</td>
                        <td className="py-2.5 text-end tabular-nums">{pct(c.avg_score)}</td>
                        <td className="py-2.5 text-end">
                          <Link
                            href={`/dashboard/teacher/analytics?${new URLSearchParams({ course: c.id, ...(days === 30 ? {} : { days: String(days) }) })}`}
                            className="text-sm font-medium text-primary hover:underline"
                            aria-label={`${t("analytics.lessonDetails")}: ${c.title}`}
                          >
                            {t("analytics.lessonDetails")}
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>

          {selected ? (
            <Card id="lessons">
              <CardHeader>
                <CardTitle className="text-base">{t("analytics.funnelTitle", { course: selected.title })}</CardTitle>
                <p className="text-sm text-muted-foreground">{t("analytics.funnelHint", { count: selected.students })}</p>
              </CardHeader>
              <CardContent>
                {funnel?.length ? (
                  <BarList
                    label={t("analytics.funnelTitle", { course: selected.title })}
                    max={Math.max(1, selected.students, ...funnel.map((r) => r.started))}
                    rows={funnel.map((r) => ({
                      key: r.lesson_id,
                      name: `${n(r.lesson_position)}. ${r.title}`,
                      note:
                        t("analytics.funnelNote", { started: r.started }) +
                        (r.avg_watch_minutes !== null ? ` · ${t("analytics.watchMinutes", { minutes: n(r.avg_watch_minutes) })}` : ""),
                      value: r.completed,
                      display: n(r.completed),
                    }))}
                  />
                ) : (
                  <p className="text-sm text-muted-foreground">{t("analytics.noLessons")}</p>
                )}
              </CardContent>
            </Card>
          ) : null}

          <p className="text-xs text-muted-foreground">{t("analytics.teacherFootnote")}</p>
        </div>
      )}
    </>
  );
}
