import type { Metadata } from "next";
import { ClipboardCheck } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Link } from "@/i18n/navigation";
import { requireArea } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatNumber } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("practice.mine");
  return { title: t("title") };
}

interface Row {
  attempt_id: string;
  exam_id: string;
  exam_title: string;
  attempt_number: number;
  status: "in_progress" | "submitted" | "graded";
  started_at: string;
  submitted_at: string | null;
  score: number | null;
  max_score: number | null;
  released: boolean;
}

export default async function MyExamsPage() {
  await requireArea("student");
  const t = await getTranslations();
  const locale = await getLocale();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_my_attempts");
  const rows = (data ?? []) as Row[];
  const n = (v: number) => formatNumber(locale, Math.round(v * 100) / 100);

  return (
    <>
      <PageHeader
        title={t("practice.mine.title")}
        subtitle={t("practice.mine.subtitle")}
        actions={
          <Button asChild variant="outline">
            <Link href="/exams">{t("practice.mine.browse")}</Link>
          </Button>
        }
      />
      {error ? <Alert variant="danger">{t("errors.genericText")}</Alert> : null}
      {rows.length === 0 && !error ? (
        <EmptyState
          icon={ClipboardCheck}
          title={t("practice.mine.empty")}
          action={
            <Button asChild>
              <Link href="/exams">{t("practice.mine.browse")}</Link>
            </Button>
          }
        >
          {t("practice.mine.emptyText")}
        </EmptyState>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map((r) => (
            <li key={r.attempt_id} className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{r.exam_title}</p>
                <p className="text-xs text-muted-foreground">
                  {t("practice.exam.attemptN", { n: r.attempt_number })} · {formatDate(locale, r.submitted_at ?? r.started_at, { timeStyle: "short" })}
                </p>
              </div>
              {r.status === "in_progress" ? (
                <Badge variant="warning">{t("practice.exam.inProgress")}</Badge>
              ) : r.released && r.score !== null ? (
                <span className="font-bold tabular-nums" dir="ltr">
                  {n(Number(r.score))} / {n(Number(r.max_score))}
                </span>
              ) : (
                <Badge variant="outline">{t("practice.exam.awaiting")}</Badge>
              )}
              <Button asChild size="sm" variant="ghost">
                <Link href={r.status === "in_progress" ? `/exams/${r.exam_id}` : `/exams/${r.exam_id}/attempts/${r.attempt_id}`}>
                  {r.status === "in_progress" ? t("practice.exam.resume") : t("practice.exam.viewResult")}
                </Link>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
