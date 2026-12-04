"use client";

import { useTransition } from "react";
import { Award, Bell, BookCheck, BookX, CheckCheck, ClipboardCheck, CreditCard, MessageSquare, Trash2, Trophy } from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { deleteNotificationAction, markAllNotificationsReadAction, markNotificationReadAction } from "@/features/notifications/actions";
import { useRouter } from "@/i18n/navigation";
import { cn, safeNextPath } from "@/lib/utils";

export interface NotificationItem {
  id: string;
  kind: string;
  title: string;
  body: string | null;
  link: string | null;
  read: boolean;
  when: string;
}

const ICONS: Record<string, React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>> = {
  achievement: Award,
  challenge: Trophy,
  exam_results: ClipboardCheck,
  payment: CreditCard,
  message: MessageSquare,
  course_approved: BookCheck,
  course_rejected: BookX,
};

export function MarkAllReadButton() {
  const t = useTranslations("notifications");
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      variant="outline"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await markAllNotificationsReadAction();
          if (!r.ok) toast.error(t("error"));
          router.refresh();
        })
      }
    >
      <CheckCheck aria-hidden />
      {t("markAll")}
    </Button>
  );
}

export function NotificationList({ items }: { items: NotificationItem[] }) {
  const t = useTranslations("notifications");
  const router = useRouter();
  const [pending, start] = useTransition();

  const open = (n: NotificationItem) =>
    start(async () => {
      if (!n.read) await markNotificationReadAction(n.id);
      if (n.link) router.push(safeNextPath(n.link, "/dashboard/notifications"));
      else router.refresh();
    });
  const remove = (n: NotificationItem) =>
    start(async () => {
      const r = await deleteNotificationAction(n.id);
      if (!r.ok) toast.error(t("error"));
      router.refresh();
    });

  return (
    <ul className="flex flex-col gap-2" aria-busy={pending}>
      {items.map((n) => {
        const Icon = ICONS[n.kind] ?? Bell;
        return (
          <li key={n.id} className={cn("flex items-start gap-3 rounded-2xl border bg-card p-4", !n.read && "border-primary/40 bg-ink-50/60 dark:bg-ink-900/40")}>
            <span className={cn("mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-surface", !n.read && "text-primary")}>
              <Icon aria-hidden className="size-5" />
            </span>
            <button type="button" className="min-w-0 flex-1 text-start" onClick={() => open(n)} disabled={pending}>
              <span className="flex flex-wrap items-center gap-2">
                <span className={cn("font-semibold", n.read && "font-medium")}>{n.title}</span>
                {!n.read ? <span className="rounded-full bg-primary px-2 py-0.5 text-[11px] font-semibold text-primary-foreground">{t("new")}</span> : null}
              </span>
              {n.body ? <span className="mt-0.5 block text-sm text-muted-foreground">{n.body}</span> : null}
              <span className="mt-1 block text-xs text-muted-foreground">
                {t(`kinds.${KNOWN.has(n.kind) ? n.kind : "other"}`)} · {n.when}
              </span>
            </button>
            <Button variant="ghost" size="icon" aria-label={t("delete")} title={t("delete")} disabled={pending} onClick={() => remove(n)}>
              <Trash2 aria-hidden />
            </Button>
          </li>
        );
      })}
    </ul>
  );
}

const KNOWN = new Set(["achievement", "challenge", "exam_results", "payment", "message", "course_approved", "course_rejected"]);
