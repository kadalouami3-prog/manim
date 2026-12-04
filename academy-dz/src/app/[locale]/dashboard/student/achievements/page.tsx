import type { Metadata } from "next";
import { Lock } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/dashboard/page-header";
import { AchievementIcon } from "@/components/gamification/achievement-icon";
import { ChallengeCard } from "@/components/gamification/challenge-card";
import { ProgressBar } from "@/components/gamification/progress-bar";
import { Alert } from "@/components/ui/alert";
import { requireArea } from "@/lib/auth/session";
import { loadMyAchievements, loadMyChallenges } from "@/lib/data/gamification";
import { cn, formatDate, formatNumber, localized } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("achievements");
  return { title: t("title") };
}

export default async function AchievementsPage() {
  await requireArea("student");
  const [t, locale, { achievements, error }, { challenges }] = await Promise.all([
    getTranslations(),
    getLocale(),
    loadMyAchievements(),
    loadMyChallenges(),
  ]);
  const earned = achievements.filter((a) => a.earned_at).length;
  const n = (v: number) => formatNumber(locale, v);

  return (
    <>
      <PageHeader
        title={t("achievements.title")}
        subtitle={t("achievements.subtitle", { earned: n(earned), total: n(achievements.length) })}
      />
      {error ? <Alert variant="danger">{t("errors.genericText")}</Alert> : null}

      <section aria-labelledby="challenges-heading" className="mb-8">
        <h2 id="challenges-heading" className="mb-3 text-lg font-semibold">
          {t("challenges.title")}
        </h2>
        {challenges.length ? (
          <div className="grid gap-3 md:grid-cols-2">
            {challenges.map((c) => (
              <ChallengeCard key={c.id} challenge={c} />
            ))}
          </div>
        ) : (
          <p className="rounded-2xl border border-dashed bg-card p-4 text-sm text-muted-foreground">{t("challenges.none")}</p>
        )}
      </section>

      <section aria-labelledby="badges-heading">
        <h2 id="badges-heading" className="mb-3 text-lg font-semibold">
          {t("achievements.badges")}
        </h2>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {achievements.map((a) => {
            const name = localized(a, "name", locale);
            const description = localized(a, "description", locale);
            return (
              <li
                key={a.id}
                className={cn("flex flex-col gap-3 rounded-2xl border bg-card p-4", a.earned_at ? "border-warning/50" : "opacity-90")}
                data-earned={a.earned_at ? "true" : "false"}
              >
                <div className="flex items-start gap-3">
                  <span
                    className={cn(
                      "inline-flex size-12 shrink-0 items-center justify-center rounded-full",
                      a.earned_at ? "bg-warning/15 text-warning" : "bg-surface text-muted-foreground",
                    )}
                  >
                    {a.earned_at ? <AchievementIcon name={a.icon} className="size-6" /> : <Lock aria-hidden className="size-5" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-semibold">{name}</h3>
                    {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
                  </div>
                </div>
                <div className="mt-auto">
                  {a.earned_at ? (
                    <p className="text-xs font-medium text-success">
                      {t("achievements.earnedOn", { date: formatDate(locale, a.earned_at) })}
                      {a.reward_points ? ` · +${n(a.reward_points)} ${t("achievements.pointsShort")}` : ""}
                    </p>
                  ) : (
                    <>
                      <ProgressBar value={a.progress} max={a.threshold} label={name} tone="primary" />
                      <p className="mt-1 text-xs text-muted-foreground">
                        {n(a.progress)} / {n(a.threshold)}
                        {a.reward_points ? ` · +${n(a.reward_points)} ${t("achievements.pointsShort")}` : ""}
                      </p>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
