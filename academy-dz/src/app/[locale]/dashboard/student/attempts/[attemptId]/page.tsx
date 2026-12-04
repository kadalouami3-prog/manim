import type { Metadata } from "next";
import { Award, Clock, Hourglass } from "lucide-react";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { AttemptReview, type ReviewData } from "@/components/assessments/attempt-review";
import { BackLink } from "@/components/assessments/back-link";
import { ExamRunner, type PaperQuestion } from "@/components/assessments/exam-runner";
import { PageHeader } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { requireViewer } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { cn, formatDate, formatNumber } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("review");
  return { title: t("title"), robots: { index: false } };
}

const UUID = /^[0-9a-f-]{36}$/i;

interface Paper {
  attempt: { id: string; exam_id: string; status: string; deadline_at: string | null; server_now: string };
  exam: { id: string; title: string; course_id: string | null };
  questions: PaperQuestion[];
}

export default async function AttemptPage({ params }: PageProps<"/[locale]/dashboard/student/attempts/[attemptId]">) {
  const { attemptId } = await params;
  await requireViewer(`/dashboard/student/attempts/${attemptId}`);
  if (!UUID.test(attemptId)) notFound();
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  const supabase = await createClient();

  const { data: paperData, error: paperError } = await supabase.rpc("get_attempt_paper", { _attempt_id: attemptId });
  if (paperError || !paperData) notFound();
  const paper = paperData as Paper;
  if (paper.attempt.status === "in_progress") {
    return (
      <ExamRunner
        attemptId={attemptId}
        title={paper.exam.title}
        deadline={paper.attempt.deadline_at}
        serverNow={paper.attempt.server_now}
        questions={paper.questions}
      />
    );
  }

  const { data, error } = await supabase.rpc("get_attempt_review", { _attempt_id: attemptId });
  if (error || !data) notFound();
  const review = data as ReviewData;
  const a = review.attempt;
  const score = a.score === null ? null : Number(a.score);
  const max = a.max_score === null ? null : Number(a.max_score);
  const percent = score !== null && max ? Math.round((score / max) * 100) : null;
  const passing = review.exam.passing_score === null ? null : Number(review.exam.passing_score);
  const passed = percent !== null && passing !== null && !a.needs_manual_grading ? percent >= passing : null;
  const courseHref = review.exam.course_id ? `/courses/${review.exam.course_id}/exams/${review.exam.id}` : "/dashboard/student/attempts";

  let pendingText: string | null = null;
  if (!review.released) {
    pendingText =
      review.exam.review_mode === "after_close" && review.exam.closes_at
        ? t("review.afterClose", { date: formatDate(locale, review.exam.closes_at, { dateStyle: "medium", timeStyle: "short" }) })
        : t("review.afterPublish");
  }

  return (
    <>
      <BackLink href={courseHref}>{review.exam.title}</BackLink>
      <PageHeader title={t("review.title")} subtitle={`${review.exam.title} · ${t("results.attempt")} ${formatNumber(locale, a.attempt_number)}`} />

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <div className={cn("rounded-2xl border bg-card p-4", passed === true && "border-success", passed === false && "border-danger")}>
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Award aria-hidden className="size-4" />
            {t("review.score")}
          </p>
          <p className="mt-1 text-3xl font-bold" dir="ltr">
            {score !== null && max !== null ? `${formatNumber(locale, score)} / ${formatNumber(locale, max)}` : "—"}
          </p>
          {percent !== null ? <p className="text-sm text-muted-foreground">{formatNumber(locale, percent)}%</p> : null}
          {passed !== null ? <p className={cn("mt-1 font-semibold", passed ? "text-success" : "text-danger")}>{passed ? t("review.passed") : t("review.failed")}</p> : null}
        </div>
        <div className="rounded-2xl border bg-card p-4">
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Clock aria-hidden className="size-4" />
            {t("review.submittedAt")}
          </p>
          <p className="mt-1 font-semibold">{a.submitted_at ? formatDate(locale, a.submitted_at, { dateStyle: "medium", timeStyle: "short" }) : "—"}</p>
        </div>
        <div className="rounded-2xl border bg-card p-4">
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Hourglass aria-hidden className="size-4" />
            {t("review.state")}
          </p>
          <p className="mt-1 font-semibold">{a.needs_manual_grading ? t("review.pendingGradingShort") : t("review.graded")}</p>
        </div>
      </div>

      {pendingText ? <Alert className="mb-5">{pendingText}</Alert> : null}
      {a.needs_manual_grading ? <Alert className="mb-5">{t("review.pendingGradingText")}</Alert> : null}

      <AttemptReview data={review} />

      <div className="mt-6">
        <Button asChild variant="outline">
          <Link href={courseHref}>{t("review.back")}</Link>
        </Button>
      </div>
    </>
  );
}
