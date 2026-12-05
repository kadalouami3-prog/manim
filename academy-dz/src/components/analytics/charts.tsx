import { TrendingDown, TrendingUp } from "lucide-react";
import { cn } from "@/lib/utils";

/** Rounds a maximum up to 1, 2 or 5 × 10ⁿ so axis ticks stay clean. */
export function niceMax(value: number): number {
  if (value <= 0) return 1;
  const exp = 10 ** Math.floor(Math.log10(value));
  const f = value / exp;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * exp;
}

/** Percentage change, or null when there is nothing to compare with. */
export function percentChange(current: number, previous: number): number | null {
  if (!previous) return null;
  return Math.round(((current - previous) / previous) * 100);
}

export interface ColumnPoint {
  key: string;
  /** Short label under the axis (shown for a few bars only). */
  axisLabel: string;
  /** Full label for the tooltip and screen readers, e.g. "5 ديسمبر 2026: 12". */
  description: string;
  value: number;
  display: string;
}

/**
 * One series over time as columns: single hue, ≤24px bars with a 4px rounded
 * data end, hairline grid, a tooltip per bar on hover/tap. The values are also
 * in the table view next to the chart, so nothing depends on hovering.
 */
export function ColumnChart({ points, label, maxLabel }: { points: ColumnPoint[]; label: string; maxLabel: (max: number) => string }) {
  const top = niceMax(Math.max(0, ...points.map((p) => p.value)));
  const last = points.length - 1;
  const middle = Math.floor(last / 2);
  // Keep tooltips and axis labels inside the card: edge bars anchor to their side.
  const anchor = (i: number) => (i <= last * 0.2 ? "start-0" : i >= last * 0.8 ? "end-0" : "left-1/2 -translate-x-1/2");
  return (
    <div className="relative pt-5">
      <span className="absolute top-0 start-0 text-xs tabular-nums text-muted-foreground">{maxLabel(top)}</span>
      <div className="pointer-events-none absolute inset-x-0 top-5 border-t border-border/70" aria-hidden />
      <div className="pointer-events-none absolute inset-x-0 top-[5.25rem] border-t border-border/50" aria-hidden />
      <ol className="relative flex h-32 items-end gap-0.5 border-b border-border" aria-label={label}>
        {points.map((p, i) => (
          <li key={p.key} className="group relative flex h-full min-w-0 flex-1 items-end justify-center">
            <span
              className="w-full max-w-6 rounded-t-[4px] bg-primary transition-opacity group-hover:opacity-75"
              style={{ height: p.value > 0 ? `${Math.max((p.value / top) * 100, 2)}%` : 0 }}
              aria-hidden
            />
            <span className="sr-only">{p.description}</span>
            <span
              aria-hidden
              className={cn(
                "pointer-events-none absolute bottom-full z-10 mb-1 hidden w-max max-w-40 rounded-lg border bg-card px-2.5 py-1.5 text-xs shadow-md group-hover:block",
                anchor(i),
              )}
            >
              <span className="block font-semibold tabular-nums">{p.display}</span>
              <span className="block text-muted-foreground">{p.axisLabel}</span>
            </span>
          </li>
        ))}
      </ol>
      <div className="relative mt-1 h-4 text-[0.7rem] text-muted-foreground" aria-hidden>
        {points.length > 0 ? <span className="absolute start-0 whitespace-nowrap">{points[0].axisLabel}</span> : null}
        {points.length > 4 ? <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap">{points[middle].axisLabel}</span> : null}
        {points.length > 1 ? <span className="absolute end-0 whitespace-nowrap">{points[last].axisLabel}</span> : null}
      </div>
    </div>
  );
}

export interface BarRow {
  key: string;
  name: string;
  value: number;
  display: string;
  /** Optional second line under the name (e.g. "of 30 students"). */
  note?: string;
}

/** Ranked horizontal bars on one baseline, one hue, value at the bar end. */
export function BarList({ rows, max, label }: { rows: BarRow[]; max?: number; label: string }) {
  const top = max ?? Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="flex flex-col gap-3" aria-label={label}>
      {rows.map((r) => (
        <li key={r.key} className="grid grid-cols-[minmax(0,9rem)_1fr] items-center gap-3 sm:grid-cols-[minmax(0,12rem)_1fr]">
          <span className="min-w-0 text-sm">
            <span className="block truncate" title={r.name}>
              {r.name}
            </span>
            {r.note ? <span className="block truncate text-xs text-muted-foreground">{r.note}</span> : null}
          </span>
          <span className="flex min-w-0 items-center gap-2">
            <span className="h-2.5 min-w-0 flex-1 rounded-e-[4px] bg-ink-50 dark:bg-ink-900/60">
              <span
                className="block h-full rounded-e-[4px] bg-primary"
                style={{ width: r.value > 0 ? `${Math.max((r.value / top) * 100, 1.5)}%` : 0 }}
              />
            </span>
            <span className="w-14 shrink-0 text-end text-sm font-medium tabular-nums">{r.display}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** "↑ 12% vs previous period", with an icon and words so it never relies on colour alone. */
export function Delta({ change, label, upIsGood = true }: { change: number | null; label: (pct: string) => string; upIsGood?: boolean }) {
  if (change === null) return null;
  const up = change > 0;
  const flat = change === 0;
  const good = flat ? null : up === upIsGood;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <p className={cn("mt-1 flex items-center gap-1 text-xs font-medium", good === null ? "text-muted-foreground" : good ? "text-success" : "text-danger")}>
      {flat ? null : <Icon aria-hidden className="size-3.5" />}
      {label(`${up ? "+" : ""}${change}`)}
    </p>
  );
}

/** A KPI tile: label, value and an optional comparison with the previous period. */
export function KpiTile({ label, value, children }: { label: string; value: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border bg-card p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-bold">{value}</p>
      {children}
    </div>
  );
}
