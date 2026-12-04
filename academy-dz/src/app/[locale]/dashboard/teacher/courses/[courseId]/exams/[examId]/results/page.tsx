import type { Metadata } from "next";
import { ClipboardCheck, Hourglass, Percent, Users } from "lucide-react";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { BackLink } from "@/components/assessments/back-link";
import { PublishResultsButton } from "@/components/assessments/grade-form";
import { PageHeader, StatCard } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Link } from "@/i18n/navigation";
import { requireArea } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatNumber } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("results");
  return { title: t("title") };
}

const UUID = /^[0-9a-f-]{36}$/i;

interface Row {
  id: string;
  student_name: string;
  attempt_number: number;
  status: "in_progress" | "submitted" | "graded";
  submitted_at: string | null;
  started_at: string;
  score: number | null;
  max_score: number | null;
  needs_manual_grading: boolean;
}

const STATUS_VARIANT = { in_progress: "default", submitted: "warning", graded: "success" } as const;

export default async function ExamResultsPage({ params }: PageProps<"/[locale]/dashboard/teacher/courses/[courseId]/exams/[examId]/results">) {
  await requireArea("teacher");
  const { courseId, examId } = await params;
  if (!UUID.test(courseId) || !UUID.test(examId)) notFound();
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  const supabase = await createClient();
  const { data: exam } = await supabase
    .from("exams")
    .select("id, title, review_mode, results_published_at, passing_score, total_points")
    .eq("id", examId)
    .eq("course_id", courseId)
    .maybeSingle();
  if (!exam) notFound();
  const { data, error } = await supabase.rpc("get_exam_results", { _exam_id: examId });
  const rows = ((data as Row[] | null) ?? []).map((r) => ({ ...r, score: r.score == null ? null : Number(r.score), max_score: r.max_score == null ? null : Number(r.max_score) }));

  const finished = rows.filter((r) => r.status !== "in_progress");
  const graded = finished.filter((r) => r.status === "graded" && r.max_score);
  const average = graded.length ? graded.reduce((s, r) => s + (r.score! / r.max_score!) * 100, 0) / graded.length : null;
  const pending = finished.filter((r) => r.needs_manual_grading).length;
  const pct = (r: Row) => (r.score !== null && r.max_score ? Math.round((r.score / r.max_score) * 100) : null);

  return (
    <>
      <BackLink href={`/dashboard/teacher/courses/${courseId}/exams/${examId}`}>{exam.title}</BackLink>
      <PageHeader
        title={t("results.title")}
        subtitle={exam.title}
        actions={exam.review_mode === "manual" ? <PublishResultsButton examId={examId} publishedAt={exam.results_published_at} /> : null}
      />
      {exam.review_mode === "manual" ? (
        <Alert className="mb-5">
          {exam.results_published_at
            ? t("results.publishedAt", { date: formatDate(locale, exam.results_published_at, { dateStyle: "medium", timeStyle: "short" }) })
            : t("results.notPublished")}
        </Alert>
      ) : null}

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <StatCard label={t("results.attempts")} value={formatNumber(locale, finished.length)} icon={<ClipboardCheck aria-hidden />} />
        <StatCard label={t("results.average")} value={average === null ? "—" : `${formatNumber(locale, Math.round(average))}%`} icon={<Percent aria-hidden />} tone="flag" />
        <StatCard label={t("results.toGrade")} value={formatNumber(locale, pending)} icon={<Hourglass aria-hidden />} tone="warning" />
      </div>

      {error ? <Alert variant="danger">{t("errors.genericText")}</Alert> : null}
      {!error && rows.length === 0 ? (
        <EmptyState className="bg-card" icon={Users} title={t("results.empty")}>
          {t("results.emptyText")}
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full min-w-[40rem] text-sm">
            <thead className="border-b bg-surface text-start text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 text-start font-semibold">{t("results.student")}</th>
                <th className="px-4 py-2.5 text-start font-semibold">{t("results.attempt")}</th>
                <th className="px-4 py-2.5 text-start font-semibold">{t("results.status")}</th>
                <th className="px-4 py-2.5 text-start font-semibold">{t("results.submitted")}</th>
                <th className="px-4 py-2.5 text-start font-semibold">{t("results.score")}</th>
                <th className="px-4 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3 font-medium">{r.student_name || "—"}</td>
                  <td className="px-4 py-3">{formatNumber(locale, r.attempt_number)}</td>
                  <td className="px-4 py-3">
                    <Badge variant={r.needs_manual_grading ? "warning" : STATUS_VARIANT[r.status]}>
                      {r.needs_manual_grading ? t("results.needsGrading") : t(`results.statuses.${r.status}`)}
                    </Badge>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {r.submitted_at ? formatDate(locale, r.submitted_at, { dateStyle: "short", timeStyle: "short" }) : "—"}
                  </td>
                  <td className="px-4 py-3 font-semibold" dir="ltr">
                    {r.score !== null && r.max_score !== null ? `${formatNumber(locale, r.score)} / ${formatNumber(locale, r.max_score)} (${pct(r)}%)` : "—"}
                  </td>
                  <td className="px-4 py-3 text-end">
                    {r.status !== "in_progress" ? (
                      <Link href={`/dashboard/teacher/courses/${courseId}/exams/${examId}/attempts/${r.id}`} className="font-semibold text-primary hover:underline">
                        {r.needs_manual_grading ? t("results.grade") : t("results.view")}
                      </Link>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
