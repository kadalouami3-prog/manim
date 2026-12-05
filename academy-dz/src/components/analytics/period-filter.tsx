import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { PERIODS, type Period } from "@/lib/data/analytics";
import { cn } from "@/lib/utils";

/** Last 7 / 30 / 90 days, as links so the choice survives a reload and can be shared. */
export function PeriodFilter({ days, basePath, extra }: { days: Period; basePath: string; extra?: Record<string, string> }) {
  const t = useTranslations("analytics");
  return (
    <nav aria-label={t("period")} className="mb-5 flex flex-wrap items-center gap-2">
      <span className="text-sm text-muted-foreground">{t("period")}</span>
      <ul className="inline-flex rounded-xl border bg-card p-0.5">
        {PERIODS.map((p) => {
          const params = new URLSearchParams({ ...extra, ...(p === 30 ? {} : { days: String(p) }) });
          const qs = params.toString();
          return (
            <li key={p}>
              <Link
                href={`${basePath}${qs ? `?${qs}` : ""}`}
                aria-current={p === days ? "page" : undefined}
                className={cn(
                  "block rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
                  p === days ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {t("lastDays", { count: p })}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** The figures behind the charts, for screen readers, printing and exact values. */
export function DataTable({ summary, headers, rows }: { summary: string; headers: string[]; rows: { key: string; cells: string[] }[] }) {
  return (
    <details className="mt-4 rounded-2xl border bg-card">
      <summary className="cursor-pointer px-4 py-3 text-sm font-medium">{summary}</summary>
      <div className="relative overflow-x-auto px-4 pb-4">
        <table className="w-full min-w-[30rem] text-sm">
          <thead className="text-muted-foreground">
            <tr className="border-b">
              {headers.map((h, i) => (
                <th key={h} scope="col" className={cn("py-2 font-medium", i === 0 ? "text-start" : "text-end")}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key} className="border-b last:border-0">
                {r.cells.map((c, i) =>
                  i === 0 ? (
                    <th key={i} scope="row" className="py-2 text-start font-normal">
                      {c}
                    </th>
                  ) : (
                    <td key={i} className="py-2 text-end tabular-nums">
                      {c}
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
