import type { Metadata } from "next";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { AnswerReview, type ReviewQuestion } from "@/components/assessments/answer-review";
import { GradeForm } from "@/components/assessments/grading";
import { PageHeader } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { localeDirection } from "@/i18n/routing";
import { requireArea } from "@/lib/auth/session";
import { signQuestionImages } from "@/lib/data/assessments";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatNumber } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("assess.grading");
  return { title: t("title") };
}

const UUID = /^[0-9a-f-]{36}$/i;

interface Review {
  released: boolean;
  manager: boolean;
  attempt: {
    id: string;
    student_name: string;
    attempt_number: number;
    status: "in_progress" | "submitted" | "graded";
    submitted_at: string | null;
    score?: number | null;
    max_score: number | null;
  };
  exam: { id: string; title: string };
  questions?: ReviewQuestion[];
}

export default async function GradeAttemptPage({ params }: PageProps<"/[locale]/dashboard/teacher/exams/[examId]/attempts/[attemptId]">) {
  await requireArea("teacher");
  const { examId, attemptId } = await params;
  if (!UUID.test(examId) || !UUID.test(attemptId)) notFound();
  const t = await getTranslations();
  const locale = await getLocale();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_attempt_review", { _attempt_id: attemptId });
  const review = data as Review | null;
  if (error || !review || !review.manager || review.exam.id !== examId) notFound();
  const questions = review.questions ?? [];
  const images = await signQuestionImages(questions.map((q) => q.image_path));
  const Back = localeDirection(locale) === "rtl" ? ArrowRight : ArrowLeft;
  const pending = questions.filter((q) => !q.grade).length;

  return (
    <>
      <Button asChild variant="ghost" size="sm" className="mb-3 -ms-2">
        <Link href={`/dashboard/teacher/exams/${examId}/results`}>
          <Back aria-hidden />
          {t("assess.results.title")}
        </Link>
      </Button>
      <PageHeader
        title={review.attempt.student_name || t("assess.grading.title")}
        subtitle={`${review.exam.title} · ${t("assess.grading.attempt", { n: review.attempt.attempt_number })}${
          review.attempt.submitted_at ? ` · ${formatDate(locale, review.attempt.submitted_at, { timeStyle: "short" })}` : ""
        }`}
      />
      {review.attempt.status === "in_progress" ? (
        <Alert>{t("assess.grading.inProgress")}</Alert>
      ) : (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-4">
            <Badge variant={pending ? "warning" : "success"}>{pending ? t("assess.grading.pending", { count: pending }) : t("assess.grading.complete")}</Badge>
            <span className="text-lg font-bold tabular-nums" dir="ltr" data-testid="attempt-score">
              {formatNumber(locale, Number(review.attempt.score ?? 0))} / {formatNumber(locale, Number(review.attempt.max_score ?? 0))}
            </span>
          </div>
          <div className="flex flex-col gap-4">
            {questions.map((q, index) => (
              <AnswerReview key={q.id} q={{ ...q, imageUrl: q.image_path ? images.get(q.image_path) : null }} index={index}>
                {q.answer_id ? (
                  <GradeForm
                    answerId={q.answer_id}
                    max={Number(q.points)}
                    points={q.grade ? Number(q.grade.points) : null}
                    feedback={q.grade?.feedback ?? null}
                    index={index}
                  />
                ) : null}
              </AnswerReview>
            ))}
          </div>
        </>
      )}
    </>
  );
}
