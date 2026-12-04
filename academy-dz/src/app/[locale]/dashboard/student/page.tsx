import type { Metadata } from "next";
import { Award, BookCheck, BookOpen, Flame, PencilRuler, Sparkles } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader, StatCard } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Link } from "@/i18n/navigation";
import { requireArea } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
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

  const [{ data: stats, error: statsError }, { data: studies }] = await Promise.all([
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
  ]);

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
