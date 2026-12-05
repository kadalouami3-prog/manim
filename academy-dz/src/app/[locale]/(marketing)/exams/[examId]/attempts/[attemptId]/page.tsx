import { Suspense } from "react";
import type { Metadata } from "next";
import { CheckCircle2, Clock, XCircle } from "lucide-react";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { AnswerReview, type ReviewQuestion } from "@/components/assessments/answer-review";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { requireViewer } from "@/lib/auth/session";
import { signQuestionImages } from "@/lib/data/assessments";
import { createClient } from "@/lib/supabase/server";
import { cn, formatDate, formatNumber } from "@/lib/utils";

const UUID = /^[0-9a-f-]{36}$/i;

export const metadata: Metadata = { robots: { index: false, follow: false } };

interface Review {
  released: boolean;
  attempt: {
    id: string;
    attempt_number: number;
    status: "in_progress" | "submitted" | "graded";
    submitted_at: string | null;
    needs_manual_grading: boolean;
    score?: number | null;
    max_score: number | null;
  };
  exam: { id: string; title: string; review_mode: "immediate" | "after_close" | "manual"; passing_score?: number | null; closes_at: string | null };
  questions?: ReviewQuestion[];
}

export default function AttemptResultPage({ params }: PageProps<"/[locale]/exams/[examId]/attempts/[attemptId]">) {
  return (
    <Suspense fallback={<div className="mx-auto h-[60vh] max-w-3xl animate-pulse px-4 py-10" aria-busy />}>
      <Result params={params} />
    </Suspense>
  );
}

async function Result({ params }: { params: Promise<{ examId: string; attemptId: string }> }) {
  const { examId, attemptId } = await params;
  if (!UUID.test(examId) || !UUID.test(attemptId)) notFound();
  await requireViewer(`/exams/${examId}/attempts/${attemptId}`);
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_attempt_review", { _attempt_id: attemptId });
  const review = data as Review | null;
  if (error || !review || review.exam.id !== examId) notFound();
  const questions = review.questions ?? [];
  const images = await signQuestionImages(questions.map((q) => q.image_path));
  const n = (v: number) => formatNumber(locale, Math.round(v * 100) / 100);
  const max = Number(review.attempt.max_score ?? 0);
  const score = Number(review.attempt.score ?? 0);
  const pct = max > 0 ? (score * 100) / max : 0;
  const passing = review.exam.passing_score === null || review.exam.passing_score === undefined ? 50 : Number(review.exam.passing_score);
  const graded = review.attempt.status === "graded";
  const passed = graded && pct >= passing;

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
      <nav className="mb-3 text-sm text-muted-foreground">
        <Link href={`/exams/${examId}`} className="hover:text-primary">
          {review.exam.title}
        </Link>
      </nav>
      <h1 className="text-2xl font-bold sm:text-3xl">{t("practice.review.title", { n: review.attempt.attempt_number })}</h1>
      {review.attempt.submitted_at ? (
        <p className="mt-1 text-sm text-muted-foreground">{t("practice.review.submittedAt", { date: formatDate(locale, review.attempt.submitted_at, { timeStyle: "short" }) })}</p>
      ) : null}

      {!review.released ? (
        <div className="mt-6 flex items-start gap-3 rounded-2xl border bg-card p-5">
          <Clock aria-hidden className="mt-0.5 size-6 shrink-0 text-primary" />
          <div>
            <h2 className="font-semibold">{t("practice.review.receivedTitle")}</h2>
            <p className="mt-1 text-muted-foreground">
              {review.exam.review_mode === "after_close" && review.exam.closes_at
                ? t("practice.review.afterClose", { date: formatDate(locale, review.exam.closes_at, { timeStyle: "short" }) })
                : t("practice.review.manual")}
            </p>
          </div>
        </div>
      ) : (
        <>
          <section
            className={cn("mt-6 flex flex-wrap items-center gap-4 rounded-2xl border p-5", graded ? (passed ? "border-success bg-success-soft" : "border-danger/40 bg-danger-soft") : "bg-card")}
            aria-label={t("practice.review.summary")}
          >
            {graded ? passed ? <CheckCircle2 aria-hidden className="size-10 text-success" /> : <XCircle aria-hidden className="size-10 text-danger" /> : <Clock aria-hidden className="size-10 text-muted-foreground" />}
            <div>
              <p className="text-3xl font-bold tabular-nums" dir="ltr" data-testid="final-score">
                {n(score)} / {n(max)}
              </p>
              <p className="text-sm font-medium">
                {graded ? (passed ? t("practice.review.passed", { pct: n(pct) }) : t("practice.review.failed", { pct: n(pct) })) : t("practice.review.partial")}
              </p>
            </div>
          </section>
          <div className="mt-6 flex flex-col gap-4">
            {questions.map((q, index) => (
              <AnswerReview key={q.id} q={{ ...q, imageUrl: q.image_path ? images.get(q.image_path) : null }} index={index} />
            ))}
          </div>
        </>
      )}

      <div className="mt-10 flex flex-wrap gap-2 border-t pt-4">
        <Button asChild variant="outline">
          <Link href={`/exams/${examId}`}>{t("practice.review.backToExam")}</Link>
        </Button>
        <Button asChild variant="ghost">
          <Link href="/dashboard/student/exams">{t("practice.review.allResults")}</Link>
        </Button>
      </div>
    </div>
  );
}
