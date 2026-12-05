import { Bell } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/server";
import { formatNumber } from "@/lib/utils";

/** Header bell with the number of unread notifications (RLS: own rows only). */
export async function NotificationBell() {
  const supabase = await createClient();
  const [{ count }, t, locale] = await Promise.all([
    supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
    getTranslations("notifications"),
    getLocale(),
  ]);
  const unread = count ?? 0;
  const label = unread ? t("bellUnread", { count: unread }) : t("title");
  return (
    <Link
      href="/dashboard/notifications"
      aria-label={label}
      title={label}
      className="relative inline-flex size-10 items-center justify-center rounded-lg text-foreground hover:bg-surface"
    >
      <Bell aria-hidden className="size-5" />
      {unread ? (
        <span
          aria-hidden
          data-testid="unread-count"
          className="absolute -end-0.5 -top-0.5 inline-flex min-w-5 items-center justify-center rounded-full bg-margin-600 px-1 text-[11px] font-bold leading-5 text-white"
        >
          {unread > 99 ? "99+" : formatNumber(locale, unread)}
        </span>
      ) : null}
    </Link>
  );
}
