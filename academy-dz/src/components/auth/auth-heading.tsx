export function AuthHeading({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="mb-6">
      <h1 className="text-2xl font-bold">{title}</h1>
      {subtitle ? <p className="mt-1.5 text-muted-foreground">{subtitle}</p> : null}
    </div>
  );
}

export function FormSkeleton({ fields = 2 }: { fields?: number }) {
  return (
    <div aria-hidden className="flex flex-col gap-4">
      {Array.from({ length: fields }, (_, i) => (
        <div key={i} className="flex flex-col gap-2">
          <div className="h-4 w-24 animate-pulse rounded bg-surface" />
          <div className="h-12 animate-pulse rounded-xl bg-surface" />
        </div>
      ))}
      <div className="h-12 animate-pulse rounded-xl bg-ink-100 dark:bg-ink-900" />
    </div>
  );
}
