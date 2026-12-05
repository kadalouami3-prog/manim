import type { Metadata } from "next";
import { ArrowLeft, ArrowRight, CheckCircle2, ClipboardList, PenLine, Users } from "lucide-react";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ResultsTools } from "@/components/assessments/grading";
import { PageHeader, StatCard } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Link } from "@/i18n/navigation";
import { localeDirection } from "@/i18n/routing";
import { requireArea } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatNumber } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("assess.results");
  return { title: t("title") };
}

const UUID = /^[0-9a-f-]{36}$/i;

interface AttemptRow {
  attempt_id: string;
  student_id: string;
  student_name: string;
  attempt_number: number;
  status: "in_progress" | "submitted" | "graded";
  started_at: string;
  submitted_at: string | null;
  score: number | null;
  max_score: number | null;
  needs_manual_grading: boolean;
}

export default async function ExamResultsPage({ params }: PageProps<"/[locale]/dashboard/teacher/exams/[examId]/results">) {
  await requireArea("teacher");
  const { examId } = await params;
  if (!UUID.test(examId)) notFound();
  const t = await getTranslations();
  const locale = await getLocale();
  const supabase = await createClient();
  const [{ data: exam }, { data, error }] = await Promise.all([
    supabase.from("exams").select("id, title, review_mode, results_published_at, passing_score, total_points").eq("id", examId).maybeSingle(),
    supabase.rpc("get_exam_attempts", { _exam_id: examId }),
  ]);
  if (!exam) notFound();
  const rows = (data ?? []) as AttemptRow[];
  const done = rows.filter((r) => r.status !== "in_progress");
  const graded = rows.filter((r) => r.status === "graded" && Number(r.max_score) > 0);
  const pct = (r: AttemptRow) => (Number(r.score) * 100) / Number(r.max_score);
  const passing = exam.passing_score === null ? 50 : Number(exam.passing_score);
  const average = graded.length ? graded.reduce((s, r) => s + pct(r), 0) / graded.length : null;
  const passed = graded.filter((r) => pct(r) >= passing).length;
  const pendingCount = rows.filter((r) => r.status === "submitted").length;
  const students = new Set(rows.map((r) => r.student_id)).size;
  const n = (v: number) => formatNumber(locale, Math.round(v * 10) / 10);
  const Back = localeDirection(locale) === "rtl" ? ArrowRight : ArrowLeft;

  return (
    <>
      <Button asChild variant="ghost" size="sm" className="mb-3 -ms-2">
        <Link href={`/dashboard/teacher/exams/${examId}`}>
          <Back aria-hidden />
          {exam.title}
        </Link>
      </Button>
      <PageHeader title={t("assess.results.title")} subtitle={exam.title} />
      {error ? <Alert variant="danger">{t("errors.genericText")}</Alert> : null}

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={t("assess.results.students")} value={n(students)} icon={<Users aria-hidden />} />
        <StatCard label={t("assess.results.submitted")} value={n(done.length)} icon={<ClipboardList aria-hidden />} />
        <StatCard label={t("assess.results.average")} value={average === null ? "—" : `${n(average)}%`} icon={<CheckCircle2 aria-hidden />} tone="flag" />
        <StatCard label={t("assess.results.toGrade")} value={n(pendingCount)} icon={<PenLine aria-hidden />} tone={pendingCount ? "warning" : "ink"} />
      </div>
      {graded.length ? (
        <p className="mb-4 text-sm text-muted-foreground">{t("assess.results.passRate", { passed, total: graded.length, passing })}</p>
      ) : null}

      <div className="mb-4 flex flex-col gap-2 rounded-2xl border bg-card p-4">
        <ResultsTools examId={examId} manualReview={exam.review_mode === "manual"} published={Boolean(exam.results_published_at)} pendingCount={pendingCount} />
        <p className="text-sm text-muted-foreground">
          {exam.review_mode === "manual"
            ? exam.results_published_at
              ? t("assess.results.manualPublished", { date: formatDate(locale, exam.results_published_at, { timeStyle: "short" }) })
              : t("assess.results.manualHidden")
            : t(`assess.results.mode.${exam.review_mode}`)}
        </p>
      </div>

      {rows.length === 0 ? (
        <EmptyState icon={ClipboardList} title={t("assess.results.empty")}>
          {t("assess.results.emptyText")}
        </EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-2xl border bg-card">
          <table className="w-full min-w-[36rem] text-sm">
            <thead className="border-b bg-surface/60 text-start text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2 text-start font-semibold">{t("assess.results.student")}</th>
                <th className="px-4 py-2 text-start font-semibold">{t("assess.results.attempt")}</th>
                <th className="px-4 py-2 text-start font-semibold">{t("assess.results.status")}</th>
                <th className="px-4 py-2 text-start font-semibold">{t("assess.results.score")}</th>
                <th className="px-4 py-2 text-start font-semibold">{t("assess.results.date")}</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => (
                <tr key={r.attempt_id}>
                  <td className="px-4 py-3 font-medium">{r.student_name || "—"}</td>
                  <td className="px-4 py-3 tabular-nums">{formatNumber(locale, r.attempt_number)}</td>
                  <td className="px-4 py-3">
                    <Badge variant={r.status === "graded" ? "success" : r.status === "submitted" ? "warning" : "outline"}>{t(`assess.results.statuses.${r.status}`)}</Badge>
                  </td>
                  <td className="px-4 py-3 tabular-nums">
                    <span dir="ltr">{r.score === null ? "—" : `${n(Number(r.score))} / ${n(Number(r.max_score))}`}</span>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">{formatDate(locale, r.submitted_at ?? r.started_at, { timeStyle: "short" })}</td>
                  <td className="px-4 py-3 text-end">
                    {r.status !== "in_progress" ? (
                      <Button asChild size="sm" variant={r.status === "submitted" ? "primary" : "ghost"}>
                        <Link href={`/dashboard/teacher/exams/${examId}/attempts/${r.attempt_id}`}>
                          {r.status === "submitted" ? t("assess.results.grade") : t("assess.results.view")}
                        </Link>
                      </Button>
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
