import { CheckCircle2, Target } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import type { MyChallenge } from "@/lib/data/gamification";
import { cn, formatDate, formatNumber } from "@/lib/utils";
import { ProgressBar } from "./progress-bar";

export async function ChallengeCard({ challenge: c }: { challenge: MyChallenge }) {
  const [t, locale] = await Promise.all([getTranslations("challenges"), getLocale()]);
  const n = (v: number) => formatNumber(locale, v);
  return (
    <article className={cn("flex flex-col gap-3 rounded-2xl border bg-card p-4", c.completed && "border-success/40")}>
      <div className="flex items-start gap-3">
        <span className={cn("inline-flex size-10 shrink-0 items-center justify-center rounded-xl", c.completed ? "bg-success/10 text-success" : "bg-warning/10 text-warning")}>
          {c.completed ? <CheckCircle2 aria-hidden className="size-5" /> : <Target aria-hidden className="size-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold">{c.title}</h3>
          {c.description ? <p className="text-sm text-muted-foreground">{c.description}</p> : null}
        </div>
      </div>
      <div>
        <ProgressBar value={c.progress} max={c.target} label={c.title} />
        <p className="mt-1 flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
          <span>{t(`metrics.${c.metric}`, { done: n(c.progress), target: n(c.target) })}</span>
          <span>
            {c.completed
              ? t("done", { points: n(c.reward_points) })
              : t("endsAt", { date: formatDate(locale, c.ends_at, { dateStyle: "medium" }), points: n(c.reward_points) })}
          </span>
        </p>
      </div>
    </article>
  );
}
