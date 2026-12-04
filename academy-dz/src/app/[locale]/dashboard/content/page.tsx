import type { Metadata } from "next";
import { Flag, ListTree, SearchCheck } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader, StatCard } from "@/components/dashboard/page-header";
import { requireArea } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatNumber } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("dashboard.content");
  return { title: t("title") };
}

export default async function ContentDashboard() {
  await requireArea("content");
  const t = await getTranslations("dashboard.content");
  const locale = await getLocale();
  const supabase = await createClient();
  const head = { count: "exact" as const, head: true };

  const [reviews, reports, chapters] = await Promise.all([
    supabase.from("courses").select("id", head).eq("status", "pending_review"),
    supabase.from("content_reports").select("id", head).eq("status", "open"),
    supabase.from("chapters").select("id", head),
  ]);
  const n = (v: number | null) => formatNumber(locale, v ?? 0);

  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} />
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label={t("pendingReviews")} value={n(reviews.count)} icon={<SearchCheck aria-hidden />} tone="warning" />
        <StatCard label={t("openReports")} value={n(reports.count)} icon={<Flag aria-hidden />} tone="margin" />
        <StatCard label={t("chapters")} value={n(chapters.count)} icon={<ListTree aria-hidden />} />
      </div>
    </>
  );
}
