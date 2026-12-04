import type { Metadata } from "next";
import { BellOff } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { MarkAllReadButton, NotificationList } from "@/components/dashboard/notification-list";
import { PageHeader } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { EmptyState } from "@/components/ui/empty-state";
import { requireViewer } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("notifications");
  return { title: t("title") };
}

export default async function NotificationsPage() {
  await requireViewer("/dashboard/notifications");
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("notifications")
    .select("id, kind, title, body, link, read_at, created_at")
    .order("created_at", { ascending: false })
    .limit(100);
  const items = (data ?? []).map((n) => ({
    id: n.id as string,
    kind: n.kind as string,
    title: n.title as string,
    body: n.body as string | null,
    link: n.link as string | null,
    read: Boolean(n.read_at),
    when: formatDate(locale, n.created_at as string, { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Algiers" }),
  }));
  const unread = items.some((n) => !n.read);

  return (
    <>
      <PageHeader title={t("notifications.title")} subtitle={t("notifications.subtitle")} actions={unread ? <MarkAllReadButton /> : null} />
      {error ? <Alert variant="danger">{t("errors.genericText")}</Alert> : null}
      {!error && items.length === 0 ? (
        <EmptyState className="bg-card" icon={BellOff} title={t("notifications.empty")}>
          {t("notifications.emptyText")}
        </EmptyState>
      ) : (
        <NotificationList items={items} />
      )}
    </>
  );
}
