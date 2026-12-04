import { cn } from "@/lib/utils";

/** The mark: a page of squared notebook paper with its red margin rule and a delta (Δ). */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" aria-hidden className={cn("size-9 shrink-0", className)}>
      <rect width="40" height="40" rx="10" fill="#2547b8" />
      <path d="M0 13.5h40M0 26.5h40M13.5 0v40M26.5 0v40" stroke="#ffffff" strokeOpacity=".12" strokeWidth="1" />
      <path d="M9 4v32" stroke="#ff4d6a" strokeWidth="1.6" strokeLinecap="round" />
      <path d="M24.5 9.5 33 30H16z" fill="none" stroke="#ffffff" strokeWidth="3.2" strokeLinejoin="round" />
    </svg>
  );
}

export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <span dir="ltr" className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      {compact ? null : (
        <span className="font-sans text-[1.05rem] font-bold tracking-tight text-foreground">
          ACADEMY <span className="text-accent">DZ</span>
        </span>
      )}
    </span>
  );
}
