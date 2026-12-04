import { CircleAlert, CircleCheck, Info } from "lucide-react";
import { cn } from "@/lib/utils";

const styles = {
  info: "border-ink-200 bg-ink-50 text-ink-900 dark:border-ink-800 dark:bg-ink-950 dark:text-ink-100",
  success: "border-transparent bg-success-soft text-success",
  danger: "border-transparent bg-danger-soft text-danger",
  warning: "border-transparent bg-warning-soft text-warning",
} as const;

const icons = { info: Info, success: CircleCheck, danger: CircleAlert, warning: CircleAlert } as const;

export function Alert({
  variant = "info",
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & { variant?: keyof typeof styles }) {
  const Icon = icons[variant];
  return (
    <div
      role={variant === "danger" ? "alert" : "status"}
      className={cn("flex items-start gap-3 rounded-xl border px-4 py-3 text-sm leading-6", styles[variant], className)}
      {...props}
    >
      <Icon aria-hidden className="mt-0.5 size-[1.1rem] shrink-0" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
