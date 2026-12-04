export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-bold sm:text-3xl">{title}</h1>
        {subtitle ? <p className="mt-1 text-muted-foreground">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

export function StatCard({
  label,
  value,
  icon,
  tone = "ink",
}: {
  label: string;
  value: string;
  icon: React.ReactNode;
  tone?: "ink" | "flag" | "margin" | "warning";
}) {
  const tones = {
    ink: "bg-ink-50 text-ink-700 dark:bg-ink-900/70 dark:text-ink-200",
    flag: "bg-success-soft text-success",
    margin: "bg-danger-soft text-danger",
    warning: "bg-warning-soft text-warning",
  } as const;
  return (
    <div className="flex items-center gap-4 rounded-2xl border bg-card p-4 sm:p-5">
      <span className={`grid size-11 shrink-0 place-items-center rounded-xl [&_svg]:size-5 ${tones[tone]}`}>{icon}</span>
      <div className="min-w-0">
        <p className="text-2xl font-bold tabular-nums">{value}</p>
        <p className="text-sm leading-snug text-muted-foreground">{label}</p>
      </div>
    </div>
  );
}
