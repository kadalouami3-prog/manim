import type { Metadata } from "next";
import { Award, BookCheck, BookOpen, Flame, PencilRuler, PlayCircle, Sparkles, Trophy } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader, StatCard } from "@/components/dashboard/page-header";
import { ActivityChart } from "@/components/gamification/activity-chart";
import { ChallengeCard } from "@/components/gamification/challenge-card";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Link } from "@/i18n/navigation";
import { requireArea } from "@/lib/auth/session";
import { loadMyChallenges } from "@/lib/data/gamification";
import { createClient } from "@/lib/supabase/server";
import { formatClock } from "@/lib/video-tracking";
import { formatNumber, localized } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("dashboard.student");
  return { title: t("title") };
}

export default async function StudentDashboard() {
  const viewer = await requireArea("student");
  const t = await getTranslations();
  const locale = await getLocale();
  const supabase = await createClient();

  const [{ data: stats, error: statsError }, { data: studies }, { data: resume }, { data: activity }, { challenges }] = await Promise.all([
    supabase.rpc("get_my_stats").maybeSingle<{
      total_points: number;
      current_streak: number;
      lessons_completed: number;
      exercises_solved: number;
      achievements_earned: number;
    }>(),
    supabase
      .from("student_profiles")
      .select("level:levels(name_ar, name_fr, name_en), stream:streams(name_ar, name_fr, name_en)")
      .eq("user_id", viewer.id)
      .maybeSingle(),
    supabase
      .from("lesson_progress")
      .select("lesson_id, course_id, position_seconds, lesson:lessons(title, course:courses(title))")
      .eq("student_id", viewer.id)
      .eq("status", "in_progress")
      .order("updated_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from("daily_activity")
      .select("activity_date, points_earned, lessons_completed, exercises_attempted, exams_submitted")
      .eq("user_id", viewer.id)
      .gte("activity_date", algiersDay(-6))
      .order("activity_date"),
    loadMyChallenges(),
  ]);
  const resumeLesson = resume?.lesson as unknown as { title: string; course: { title: string } | null } | null;

  const level = studies?.level as unknown as Record<string, string> | null;
  const stream = studies?.stream as unknown as Record<string, string> | null;
  const n = (v: number | undefined) => formatNumber(locale, Number(v ?? 0));
  const hasActivity = stats && Number(stats.total_points) + Number(stats.lessons_completed) + Number(stats.exercises_solved) > 0;

  return (
    <>
      <PageHeader title={t("dashboard.greeting", { name: viewer.fullName || viewer.email })} subtitle={t("dashboard.student.subtitle")} />

      {level ? (
        <p className="mb-5 inline-flex rounded-full bg-card px-3 py-1 text-sm font-medium ring-1 ring-border">
          {t("dashboard.student.yourLevel", {
            level: [localized(level, "name", locale), stream ? localized(stream, "name", locale) : null].filter(Boolean).join(" — "),
          })}
        </p>
      ) : (
        <Alert variant="warning" className="mb-5">
          <span>{t("dashboard.student.levelMissing")} </span>
          <Link href="/dashboard/profile" className="font-semibold underline underline-offset-4">
            {t("dashboard.student.levelMissingAction")}
          </Link>
        </Alert>
      )}

      {statsError ? (
        <Alert variant="danger" className="mb-5">
          {t("errors.genericText")}
        </Alert>
      ) : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <StatCard label={t("dashboard.student.points")} value={n(stats?.total_points)} icon={<Sparkles aria-hidden />} />
        <StatCard label={t("dashboard.student.streak")} value={n(stats?.current_streak)} icon={<Flame aria-hidden />} tone="margin" />
        <StatCard label={t("dashboard.student.lessons")} value={n(stats?.lessons_completed)} icon={<BookCheck aria-hidden />} tone="flag" />
        <StatCard label={t("dashboard.student.exercises")} value={n(stats?.exercises_solved)} icon={<PencilRuler aria-hidden />} />
        <StatCard label={t("dashboard.student.achievements")} value={n(stats?.achievements_earned)} icon={<Award aria-hidden />} tone="warning" />
      </div>

      {resume && resumeLesson ? (
        <Link
          href={`/courses/${resume.course_id}/lessons/${resume.lesson_id}`}
          className="mt-6 flex items-center gap-4 rounded-2xl border bg-card p-4 hover:border-primary"
        >
          <span className="inline-flex size-12 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <PlayCircle aria-hidden className="size-6" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm text-muted-foreground">{t("dashboard.student.continue")}</span>
            <span className="block truncate font-semibold">{resumeLesson.title}</span>
            <span className="block truncate text-sm text-muted-foreground">
              {resumeLesson.course?.title}
              {resume.position_seconds >= 10 ? ` · ${t("dashboard.student.resumeAt", { time: formatClock(resume.position_seconds) })}` : ""}
            </span>
          </span>
        </Link>
      ) : null}

      {hasActivity ? (
        <div className="mt-6 grid gap-4 lg:grid-cols-2">
          <section aria-labelledby="week-heading" className="rounded-2xl border bg-card p-4">
            <h2 id="week-heading" className="mb-3 font-semibold">
              {t("dashboard.student.week")}
            </h2>
            <ActivityChart days={lastSevenDays(activity ?? [])} />
          </section>
          <section aria-labelledby="challenge-heading" className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 id="challenge-heading" className="font-semibold">
                {t("challenges.title")}
              </h2>
              <div className="flex gap-3 text-sm">
                <Link href="/dashboard/student/achievements" className="font-medium text-primary hover:underline">
                  {t("dashboard.nav.achievements")}
                </Link>
                <Link href="/dashboard/student/leaderboard" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                  <Trophy aria-hidden className="size-4" />
                  {t("dashboard.nav.leaderboard")}
                </Link>
              </div>
            </div>
            {challenges.length ? (
              challenges.slice(0, 2).map((c) => <ChallengeCard key={c.id} challenge={c} />)
            ) : (
              <p className="rounded-2xl border border-dashed bg-card p-4 text-sm text-muted-foreground">{t("challenges.none")}</p>
            )}
          </section>
        </div>
      ) : null}

      {!hasActivity && !statsError ? (
        <EmptyState
          className="mt-6 bg-card"
          icon={BookOpen}
          title={t("dashboard.student.emptyTitle")}
          action={
            <Button asChild variant="outline">
              <Link href="/#curriculum">{t("landing.hero.ctaSecondary")}</Link>
            </Button>
          }
        >
          {t("dashboard.student.emptyText")}
        </EmptyState>
      ) : null}
    </>
  );
}

/** A date in Algeria, `offset` days from today, as YYYY-MM-DD. */
function algiersDay(offset: number, now = new Date()): string {
  const local = new Date(now.getTime() + 60 * 60 * 1000 + offset * 86400000);
  return local.toISOString().slice(0, 10);
}

interface DayRow {
  activity_date: string;
  points_earned: number;
  lessons_completed: number;
  exercises_attempted: number;
  exams_submitted: number;
}

function lastSevenDays(rows: DayRow[]) {
  const byDate = new Map(rows.map((r) => [r.activity_date, r]));
  return Array.from({ length: 7 }, (_, i) => {
    const date = algiersDay(i - 6);
    const r = byDate.get(date);
    return {
      date,
      points: r?.points_earned ?? 0,
      lessons: r?.lessons_completed ?? 0,
      exercises: r?.exercises_attempted ?? 0,
      exams: r?.exams_submitted ?? 0,
    };
  });
}
