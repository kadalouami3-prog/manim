import { getLocale, getTranslations } from "next-intl/server";
import { cn, formatDate, formatNumber } from "@/lib/utils";

export interface DayActivity {
  date: string;
  points: number;
  lessons: number;
  exercises: number;
  exams: number;
}

/** Points earned on each of the last seven days (Algeria time); today is the last bar. */
export async function ActivityChart({ days }: { days: DayActivity[] }) {
  const [t, locale] = await Promise.all([getTranslations("dashboard.student"), getLocale()]);
  const max = Math.max(1, ...days.map((d) => d.points));
  const total = days.reduce((s, d) => s + d.points, 0);
  const activeDays = days.filter((d) => d.points + d.lessons + d.exercises + d.exams > 0).length;
  return (
    <figure>
      <ol className="flex h-40 items-end gap-2" aria-label={t("weekChartLabel")}>
        {days.map((d, i) => {
          const day = formatDate(locale, `${d.date}T12:00:00Z`, { weekday: "short", dateStyle: undefined });
          const full = formatDate(locale, `${d.date}T12:00:00Z`, { weekday: "long", day: "numeric", month: "long", dateStyle: undefined });
          const pct = Math.round((d.points / max) * 100);
          const today = i === days.length - 1;
          return (
            <li key={d.date} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1">
              <span className="text-xs tabular-nums text-muted-foreground">{d.points ? formatNumber(locale, d.points) : ""}</span>
              <span
                className={cn("w-full max-w-10 rounded-t-md", today ? "bg-primary" : "bg-ink-300 dark:bg-ink-700", d.points === 0 && "bg-surface")}
                style={{ height: `${Math.max(pct, 3)}%` }}
                title={t("dayTooltip", { day: full, points: formatNumber(locale, d.points), lessons: formatNumber(locale, d.lessons) })}
              />
              <span className={cn("text-xs", today ? "font-semibold" : "text-muted-foreground")}>
                <span className="sr-only">{t("dayTooltip", { day: full, points: formatNumber(locale, d.points), lessons: formatNumber(locale, d.lessons) })}</span>
                <span aria-hidden>{day}</span>
              </span>
            </li>
          );
        })}
      </ol>
      <figcaption className="mt-3 text-sm text-muted-foreground">
        {t("weekSummary", { points: formatNumber(locale, total), days: formatNumber(locale, activeDays) })}
      </figcaption>
    </figure>
  );
}
