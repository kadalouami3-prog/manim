import type { Metadata } from "next";
import { Medal, Trophy } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";
import { Link } from "@/i18n/navigation";
import { requireArea } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { cn, formatNumber, localized } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("leaderboard");
  return { title: t("title") };
}

const PERIODS = ["week", "month", "all"] as const;
type Period = (typeof PERIODS)[number];

interface Row {
  rank: number;
  display_name: string;
  points: number;
  is_me: boolean;
}

export default async function LeaderboardPage({ searchParams }: PageProps<"/[locale]/dashboard/student/leaderboard">) {
  const viewer = await requireArea("student");
  const sp = await searchParams;
  const period: Period = PERIODS.find((p) => p === sp.period) ?? "week";
  const everyone = sp.scope === "all";
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  const supabase = await createClient();
  const { data: me } = await supabase
    .from("student_profiles")
    .select("level_id, leaderboard_visibility, level:levels(name_ar, name_fr, name_en)")
    .eq("user_id", viewer.id)
    .maybeSingle();
  const levelId = (me?.level_id as string | null) ?? null;
  const scopedToLevel = !everyone && Boolean(levelId);
  const { data, error } = await supabase.rpc("get_leaderboard", { _period: period, _level_id: scopedToLevel ? levelId : null, _limit: 50 });
  const rows = (data ?? []) as Row[];
  const visibility = (me?.leaderboard_visibility as string | undefined) ?? "anonymous";
  const level = me?.level as unknown as Record<string, string> | null;

  const href = (p: Period, all: boolean) => ({ pathname: "/dashboard/student/leaderboard", query: { period: p, ...(all ? { scope: "all" } : {}) } });
  const pill = (active: boolean) =>
    cn("rounded-full px-3 py-1.5 text-sm font-medium ring-1 ring-border", active ? "bg-primary text-primary-foreground ring-primary" : "bg-card hover:bg-surface");

  return (
    <>
      <PageHeader title={t("leaderboard.title")} subtitle={t("leaderboard.subtitle")} />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <nav aria-label={t("leaderboard.period")} className="flex flex-wrap gap-2">
          {PERIODS.map((p) => (
            <Link key={p} href={href(p, everyone)} aria-current={p === period ? "page" : undefined} className={pill(p === period)}>
              {t(`leaderboard.periods.${p}`)}
            </Link>
          ))}
        </nav>
        {levelId ? (
          <nav aria-label={t("leaderboard.scope")} className="flex flex-wrap gap-2">
            <Link href={href(period, false)} aria-current={scopedToLevel ? "page" : undefined} className={pill(scopedToLevel)}>
              {level ? localized(level, "name", locale) : t("leaderboard.myLevel")}
            </Link>
            <Link href={href(period, true)} aria-current={!scopedToLevel ? "page" : undefined} className={pill(!scopedToLevel)}>
              {t("leaderboard.allLevels")}
            </Link>
          </nav>
        ) : null}
      </div>

      <Alert className="mb-4">
        <span>{t(`leaderboard.privacy.${visibility === "public" || visibility === "hidden" ? visibility : "anonymous"}`)} </span>
        <Link href="/dashboard/profile" className="font-semibold underline underline-offset-4">
          {t("leaderboard.changePrivacy")}
        </Link>
      </Alert>

      {error ? <Alert variant="danger">{t("errors.genericText")}</Alert> : null}
      {!error && rows.length === 0 ? (
        <EmptyState className="bg-card" icon={Trophy} title={t("leaderboard.empty")}>
          {t("leaderboard.emptyText")}
        </EmptyState>
      ) : (
        <ol className="overflow-hidden rounded-2xl border bg-card" aria-label={t("leaderboard.title")}>
          {rows.map((r, i) => (
            <li
              key={`${r.rank}-${i}`}
              aria-current={r.is_me ? "true" : undefined}
              className={cn("flex items-center gap-3 border-b px-4 py-3 last:border-b-0", r.is_me && "bg-ink-50 font-semibold dark:bg-ink-900/60")}
            >
              <span className="inline-flex w-8 shrink-0 justify-center tabular-nums">
                {r.rank <= 3 ? (
                  <Medal aria-label={formatNumber(locale, r.rank)} className={cn("size-6", r.rank === 1 ? "text-warning" : r.rank === 2 ? "text-muted-foreground" : "text-margin-500")} />
                ) : (
                  formatNumber(locale, r.rank)
                )}
              </span>
              <span className="min-w-0 flex-1 truncate">
                {r.display_name}
                {r.is_me ? <span className="ms-2 text-xs font-medium text-primary">({t("leaderboard.you")})</span> : null}
              </span>
              <span className="shrink-0 tabular-nums">
                {formatNumber(locale, Number(r.points))} <span className="text-xs text-muted-foreground">{t("achievements.pointsShort")}</span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}
