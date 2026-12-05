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
  const t = await getTranslations("studentResults");
  return { title: t("title") };
}

interface ExamInfo {
  title: string;
  review_mode: "immediate" | "after_close" | "manual";
  closes_at: string | null;
  results_published_at: string | null;
}

/** Mirrors public.attempt_review_released for display; the database decides what is actually shown. */
function released(exam: ExamInfo | null, status: string) {
  if (!exam || status === "in_progress") return false;
  if (exam.review_mode === "immediate") return true;
  if (exam.review_mode === "after_close") return Boolean(exam.closes_at && new Date(exam.closes_at) < new Date());
  return Boolean(exam.results_published_at && new Date(exam.results_published_at) <= new Date());
}

export default async function StudentAttemptsPage() {
  const viewer = await requireArea("student");
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("exam_attempts")
    .select("id, attempt_number, status, started_at, submitted_at, score, max_score, needs_manual_grading, exams(title, review_mode, closes_at, results_published_at)")
    .eq("student_id", viewer.id)
    .order("started_at", { ascending: false })
    .limit(100);
  const attempts = data ?? [];

  return (
    <>
      <PageHeader title={t("studentResults.title")} subtitle={t("studentResults.subtitle")} />
      {error ? <Alert variant="danger">{t("errors.genericText")}</Alert> : null}
      {!error && attempts.length === 0 ? (
        <EmptyState
          className="bg-card"
          icon={ClipboardCheck}
          title={t("studentResults.empty")}
          action={
            <Button asChild>
              <Link href="/dashboard/student/courses">{t("studentResults.toCourses")}</Link>
            </Button>
          }
        >
          {t("studentResults.emptyText")}
        </EmptyState>
      ) : (
        <ul className="flex flex-col gap-2">
          {attempts.map((a) => {
            const exam = a.exams as unknown as ExamInfo | null;
            const show = released(exam, a.status) && a.score !== null && a.max_score;
            return (
              <li key={a.id}>
                <Link href={`/dashboard/student/attempts/${a.id}`} className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-4 hover:border-primary">
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{exam?.title ?? "—"}</p>
                    <p className="text-sm text-muted-foreground">
                      {t("results.attempt")} {formatNumber(locale, a.attempt_number)} · {formatDate(locale, a.submitted_at ?? a.started_at)}
                    </p>
                  </div>
                  {a.status === "in_progress" ? (
                    <Badge>{t("studentResults.inProgress")}</Badge>
                  ) : a.needs_manual_grading ? (
                    <Badge variant="warning">{t("review.pendingGradingShort")}</Badge>
                  ) : show ? (
                    <span className="text-lg font-bold" dir="ltr">
                      {formatNumber(locale, Number(a.score))} / {formatNumber(locale, Number(a.max_score))}
                    </span>
                  ) : (
                    <Badge variant="outline">{t("studentResults.awaiting")}</Badge>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
