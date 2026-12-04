import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/dashboard/page-header";
import { ChallengeForm, ChallengeRowActions } from "@/components/gamification/challenge-admin";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { toAlgiersInput } from "@/features/assessments/schemas";
import { requireArea } from "@/lib/auth/session";
import { getCurriculum } from "@/lib/data/public";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatNumber, localized } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("adminChallenges");
  return { title: t("title") };
}

/** Next Sunday 00:00 → the Sunday after (the Algerian school week starts on Sunday). */
function nextWeek(now = new Date()) {
  const local = new Date(now.getTime() + 60 * 60 * 1000);
  const daysToSunday = (7 - local.getUTCDay()) % 7 || 7;
  const start = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + daysToSunday) - 60 * 60 * 1000;
  return { startsAt: toAlgiersInput(new Date(start).toISOString()), endsAt: toAlgiersInput(new Date(start + 7 * 86400000).toISOString()) };
}

export default async function AdminChallengesPage() {
  await requireArea("admin");
  const [t, locale, curriculum] = await Promise.all([getTranslations(), getLocale(), getCurriculum()]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("challenges")
    .select("id, title, description, level_id, metric, target, reward_points, starts_at, ends_at, is_active, challenge_completions(count)")
    .order("starts_at", { ascending: false })
    .limit(100);
  const levels = (curriculum?.levels ?? []).map((l) => ({ id: l.id, name: localized(l, "name", locale) }));
  const n = (v: number) => formatNumber(locale, v);
  const nowMs = currentTime();

  return (
    <>
      <PageHeader title={t("adminChallenges.title")} subtitle={t("adminChallenges.subtitle")} />
      <section aria-labelledby="new-challenge" className="mb-8 max-w-3xl">
        <h2 id="new-challenge" className="mb-3 text-lg font-semibold">
          {t("adminChallenges.new")}
        </h2>
        <ChallengeForm levels={levels} defaults={nextWeek()} />
      </section>

      <section aria-labelledby="all-challenges">
        <h2 id="all-challenges" className="mb-3 text-lg font-semibold">
          {t("adminChallenges.list")}
        </h2>
        {error ? <Alert variant="danger">{t("errors.genericText")}</Alert> : null}
        {!error && (data ?? []).length === 0 ? <p className="text-sm text-muted-foreground">{t("adminChallenges.empty")}</p> : null}
        <ul className="flex flex-col gap-2">
          {(data ?? []).map((c) => {
            const running = c.is_active && new Date(c.starts_at).getTime() <= nowMs && new Date(c.ends_at).getTime() > nowMs;
            const ended = new Date(c.ends_at).getTime() <= nowMs;
            const completions = (c.challenge_completions as unknown as { count: number }[])?.[0]?.count ?? 0;
            return (
              <li key={c.id} className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-4">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">
                    {c.title}
                    {running ? (
                      <Badge variant="success">{t("adminChallenges.running")}</Badge>
                    ) : ended ? (
                      <Badge variant="outline">{t("adminChallenges.ended")}</Badge>
                    ) : c.is_active ? (
                      <Badge>{t("adminChallenges.scheduled")}</Badge>
                    ) : (
                      <Badge variant="warning">{t("adminChallenges.inactive")}</Badge>
                    )}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {t(`adminChallenges.metrics.${c.metric as "points_earned"}`)} · {n(c.target)} · +{n(c.reward_points)} {t("achievements.pointsShort")} ·{" "}
                    {levels.find((l) => l.id === c.level_id)?.name ?? t("adminChallenges.allLevels")}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {formatDate(locale, c.starts_at, { dateStyle: "medium", timeStyle: "short" })} → {formatDate(locale, c.ends_at, { dateStyle: "medium", timeStyle: "short" })} ·{" "}
                    {t("adminChallenges.completions", { count: completions })}
                  </p>
                </div>
                <ChallengeRowActions id={c.id} active={c.is_active} title={c.title} />
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}

function currentTime() {
  return Date.now();
}
