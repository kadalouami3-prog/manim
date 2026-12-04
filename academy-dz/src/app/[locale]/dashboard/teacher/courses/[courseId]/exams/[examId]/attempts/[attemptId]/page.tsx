import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { AttemptReview, type ReviewData } from "@/components/assessments/attempt-review";
import { BackLink } from "@/components/assessments/back-link";
import { PageHeader } from "@/components/dashboard/page-header";
import { Badge } from "@/components/ui/badge";
import { requireArea } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatNumber } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("results");
  return { title: t("title") };
}

const UUID = /^[0-9a-f-]{36}$/i;

export default async function GradeAttemptPage({ params }: PageProps<"/[locale]/dashboard/teacher/courses/[courseId]/exams/[examId]/attempts/[attemptId]">) {
  await requireArea("teacher");
  const { courseId, examId, attemptId } = await params;
  if (![courseId, examId, attemptId].every((id) => UUID.test(id))) notFound();
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_attempt_review", { _attempt_id: attemptId });
  const review = data as ReviewData | null;
  if (error || !review || !review.is_manager || review.exam.id !== examId) notFound();
  const a = review.attempt;
  const path = `/dashboard/teacher/courses/${courseId}/exams/${examId}`;

  return (
    <>
      <BackLink href={`${path}/results`}>{t("results.title")}</BackLink>
      <PageHeader
        title={a.student_name || "—"}
        subtitle={`${review.exam.title} · ${t("results.attempt")} ${formatNumber(locale, a.attempt_number)}${a.submitted_at ? ` · ${formatDate(locale, a.submitted_at, { dateStyle: "medium", timeStyle: "short" })}` : ""}`}
        actions={
          <Badge variant={a.needs_manual_grading ? "warning" : "success"} className="text-sm">
            {a.score !== null && a.max_score !== null ? `${formatNumber(locale, Number(a.score))} / ${formatNumber(locale, Number(a.max_score))}` : "—"}
          </Badge>
        }
      />
      <AttemptReview data={review} gradingPath={path} />
    </>
  );
}
