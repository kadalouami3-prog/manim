import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { BarList, ColumnChart, Delta, KpiTile, percentChange } from "@/components/analytics/charts";
import { DataTable, PeriodFilter } from "@/components/analytics/period-filter";
import { PageHeader } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { requirePermission } from "@/lib/auth/session";
import { bucketLabels, localName, parsePeriod, toColumns, type PlatformAnalytics, type PlatformPoint } from "@/lib/data/analytics";
import { createClient } from "@/lib/supabase/server";
import { formatNumber } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("analytics");
  return { title: t("title") };
}

export default async function PlatformAnalyticsPage({ searchParams }: PageProps<"/[locale]/dashboard/content/analytics">) {
  await requirePermission("content", "analytics.view");
  const days = parsePeriod((await searchParams).days);
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("platform_analytics", { _days: days });
  const a = data as PlatformAnalytics | null;

  const n = (v: number | null | undefined) => formatNumber(locale, Number(v ?? 0));
  const dzd = (v: number | null | undefined) => t("common.dzd", { amount: n(v) });
  const vsPrev = (pct: string) => t("analytics.vsPrevious", { pct });
  const weekOf = (date: string) => t("analytics.weekOf", { date });

  return (
    <>
      <PageHeader title={t("analytics.title")} subtitle={t("analytics.subtitle")} />
      <PeriodFilter days={days} basePath="/dashboard/content/analytics" />
      {error || !a ? (
        <Alert variant="danger">{t("errors.genericText")}</Alert>
      ) : (
        <PlatformBody a={a} locale={locale} t={t} n={n} dzd={dzd} vsPrev={vsPrev} weekOf={weekOf} />
      )}
    </>
  );
}

type T = Awaited<ReturnType<typeof getTranslations>>;

function PlatformBody({
  a,
  locale,
  t,
  n,
  dzd,
  vsPrev,
  weekOf,
}: {
  a: PlatformAnalytics;
  locale: string;
  t: T;
  n: (v: number | null | undefined) => string;
  dzd: (v: number | null | undefined) => string;
  vsPrev: (pct: string) => string;
  weekOf: (date: string) => string;
}) {
  const tt = a.totals;
  const cols = (pick: (p: PlatformPoint) => number, money = false) =>
    toColumns(a.series, pick, { locale, bucket: a.bucket, weekOf, unit: money ? (v) => t("common.dzd", { amount: v }) : undefined });
  const charts: { key: string; title: string; total: string; points: ReturnType<typeof cols>; money?: boolean; unique?: boolean }[] = [
    { key: "signups", title: t("analytics.charts.signups"), total: n(tt.new_users), points: cols((p) => p.signups) },
    { key: "active", title: t("analytics.charts.active"), total: n(tt.active_learners), points: cols((p) => p.active), unique: true },
    { key: "lessons", title: t("analytics.charts.lessons"), total: n(tt.lessons), points: cols((p) => p.lessons) },
    { key: "exams", title: t("analytics.charts.exams"), total: n(tt.exams), points: cols((p) => p.exams) },
  ];
  if (a.money) charts.push({ key: "revenue", title: t("analytics.charts.revenue"), total: dzd(tt.revenue), points: cols((p) => Number(p.revenue ?? 0), true), money: true });

  return (
    <div className="flex flex-col gap-6">
      <section aria-labelledby="kpi-heading">
        <h2 id="kpi-heading" className="sr-only">
          {t("analytics.periodFigures")}
        </h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
          <KpiTile label={t("analytics.kpi.newUsers")} value={n(tt.new_users)}>
            <Delta change={percentChange(tt.new_users, tt.new_users_prev)} label={vsPrev} />
          </KpiTile>
          <KpiTile label={t("analytics.kpi.activeLearners")} value={n(tt.active_learners)}>
            <Delta change={percentChange(tt.active_learners, tt.active_learners_prev)} label={vsPrev} />
          </KpiTile>
          <KpiTile label={t("analytics.kpi.enrollments")} value={n(tt.enrollments)}>
            <Delta change={percentChange(tt.enrollments, tt.enrollments_prev)} label={vsPrev} />
          </KpiTile>
          <KpiTile label={t("analytics.kpi.lessons")} value={n(tt.lessons)}>
            <Delta change={percentChange(tt.lessons, tt.lessons_prev)} label={vsPrev} />
          </KpiTile>
          <KpiTile label={t("analytics.kpi.exams")} value={n(tt.exams)}>
            <Delta change={percentChange(tt.exams, tt.exams_prev)} label={vsPrev} />
          </KpiTile>
          <KpiTile label={t("analytics.kpi.avgScore")} value={tt.avg_score === null ? "—" : `${n(tt.avg_score)}٪`} />
        </div>
        {a.money ? (
          <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-3">
            <KpiTile label={t("analytics.kpi.revenue")} value={dzd(tt.revenue)}>
              <Delta change={percentChange(Number(tt.revenue ?? 0), Number(tt.revenue_prev ?? 0))} label={vsPrev} />
            </KpiTile>
            <KpiTile label={t("analytics.kpi.payments")} value={n(tt.payments)} />
            <KpiTile label={t("analytics.kpi.subscribers")} value={n(a.snapshot.active_subscribers)} />
          </div>
        ) : null}
      </section>

      <section aria-labelledby="totals-heading" className="rounded-2xl border bg-card p-4">
        <h2 id="totals-heading" className="mb-3 text-sm font-semibold text-muted-foreground">
          {t("analytics.snapshot")}
        </h2>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(
            [
              ["users", a.snapshot.users],
              ["students", a.snapshot.students],
              ["teachers", a.snapshot.teachers],
              ["courses", a.snapshot.published_courses],
            ] as const
          ).map(([key, value]) => (
            <div key={key}>
              <dt className="text-sm text-muted-foreground">{t(`analytics.totals.${key}`)}</dt>
              <dd className="text-xl font-bold">{n(value)}</dd>
            </div>
          ))}
        </dl>
      </section>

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
                  <span className="text-sm font-normal text-muted-foreground">{c.unique ? t("analytics.periodUnique", { value: c.total }) : t("analytics.periodTotal", { value: c.total })}</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <ColumnChart points={c.points} label={c.title} maxLabel={(m) => (c.money ? t("common.dzd", { amount: n(m) }) : n(m))} />
              </CardContent>
            </Card>
          ))}
        </div>
        <DataTable
          summary={t("analytics.tableView")}
          headers={[t("analytics.table.period"), ...charts.map((c) => c.title)]}
          rows={a.series.map((p) => {
            const { long } = bucketLabels(locale, p.start, a.bucket, weekOf);
            const cells = [n(p.signups), n(p.active), n(p.lessons), n(p.exams)];
            if (a.money) cells.push(dzd(p.revenue));
            return { key: p.start, cells: [long, ...cells] };
          })}
        />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("analytics.byLevel")}</CardTitle>
          </CardHeader>
          <CardContent>
            <BarList
              label={t("analytics.byLevel")}
              rows={a.levels.map((l) => ({ key: l.id, name: localName(l, locale), value: l.students, display: n(l.students) }))}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("analytics.byWilaya")}</CardTitle>
          </CardHeader>
          <CardContent>
            {a.wilayas.length ? (
              <BarList
                label={t("analytics.byWilaya")}
                rows={a.wilayas.map((w) => ({ key: String(w.code), name: locale === "ar" ? w.name_ar : w.name_fr, value: w.students, display: n(w.students) }))}
              />
            ) : (
              <p className="text-sm text-muted-foreground">{t("analytics.noWilaya")}</p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">{t("analytics.topCourses")}</CardTitle>
        </CardHeader>
        <CardContent>
          {a.top_courses.length ? (
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[32rem] text-sm">
                <thead className="text-muted-foreground">
                  <tr className="border-b">
                    <th scope="col" className="py-2 text-start font-medium">{t("analytics.table.course")}</th>
                    <th scope="col" className="py-2 text-end font-medium">{t("analytics.table.newEnrollments")}</th>
                    <th scope="col" className="py-2 text-end font-medium">{t("analytics.table.activeStudents")}</th>
                    <th scope="col" className="py-2 text-end font-medium">{t("analytics.table.lessonsCompleted")}</th>
                  </tr>
                </thead>
                <tbody>
                  {a.top_courses.map((c) => (
                    <tr key={c.id} className="border-b last:border-0">
                      <td className="py-2.5">
                        <Link href={`/courses/${c.id}`} className="font-medium hover:text-primary">
                          {c.title}
                        </Link>
                      </td>
                      <td className="py-2.5 text-end tabular-nums">{n(c.enrollments)}</td>
                      <td className="py-2.5 text-end tabular-nums">{n(c.active)}</td>
                      <td className="py-2.5 text-end tabular-nums">{n(c.lessons_completed)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">{t("analytics.noEnrollments")}</p>
          )}
        </CardContent>
      </Card>

      {a.money ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t("analytics.byMethod")}</CardTitle>
            </CardHeader>
            <CardContent>
              {a.payment_methods?.length ? (
                <BarList
                  label={t("analytics.byMethod")}
                  rows={a.payment_methods.map((m) => ({
                    key: m.method,
                    name: t(`analytics.methods.${m.method}`),
                    note: t("analytics.paymentsCount", { count: m.count }),
                    value: m.total,
                    display: n(m.total),
                  }))}
                />
              ) : (
                <p className="text-sm text-muted-foreground">{t("analytics.noPayments")}</p>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t("analytics.byPlan")}</CardTitle>
            </CardHeader>
            <CardContent>
              {a.plans?.length ? (
                <BarList
                  label={t("analytics.byPlan")}
                  rows={a.plans.map((p) => ({ key: p.id, name: localName(p, locale), value: p.subscribers, display: n(p.subscribers) }))}
                />
              ) : (
                <p className="text-sm text-muted-foreground">{t("analytics.noSubscribers")}</p>
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      <p className="text-xs text-muted-foreground">{t("analytics.footnote")}</p>
    </div>
  );
}
