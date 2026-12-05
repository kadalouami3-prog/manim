import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function EmptyState({
  icon: Icon,
  title,
  children,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center rounded-2xl border border-dashed px-6 py-10 text-center", className)}>
      <span className="mb-4 grid size-12 place-items-center rounded-2xl bg-ink-50 text-ink-700 dark:bg-ink-900 dark:text-ink-200">
        <Icon aria-hidden className="size-6" />
      </span>
      <h3 className="text-base font-semibold">{title}</h3>
      {children ? <p className="mt-1 max-w-md text-sm text-muted-foreground">{children}</p> : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}
