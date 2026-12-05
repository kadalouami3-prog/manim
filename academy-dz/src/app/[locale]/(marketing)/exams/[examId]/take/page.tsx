import { Suspense } from "react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { ExamRunner, type PaperQuestion } from "@/components/assessments/exam-runner";
import type { QuestionType } from "@/features/assessments/schemas";
import { redirect } from "@/i18n/navigation";
import { requireViewer } from "@/lib/auth/session";
import { signQuestionImages } from "@/lib/data/assessments";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f-]{36}$/i;

export const metadata: Metadata = { robots: { index: false, follow: false } };

interface Paper {
  attempt: { id: string; exam_id: string; deadline_at: string | null; now: string };
  exam: { title: string };
  questions: (Omit<PaperQuestion, "imageUrl"> & { image_path: string | null })[];
}

export default function TakeExamPage({ params }: PageProps<"/[locale]/exams/[examId]/take">) {
  return (
    <Suspense fallback={<div className="mx-auto h-[70vh] max-w-[1100px] animate-pulse px-4 py-10" aria-busy />}>
      <Take params={params} />
    </Suspense>
  );
}

async function Take({ params }: { params: Promise<{ examId: string }> }) {
  const { examId } = await params;
  if (!UUID.test(examId)) notFound();
  await requireViewer(`/exams/${examId}`);
  const locale = await getLocale();
  const supabase = await createClient();
  const { data: mine } = await supabase.rpc("get_my_attempts", { _exam_id: examId });
  const open = ((mine ?? []) as { attempt_id: string; status: string }[]).find((a) => a.status === "in_progress");
  if (!open) return redirect({ href: `/exams/${examId}`, locale });

  const { data, error } = await supabase.rpc("get_attempt_paper", { _attempt_id: open.attempt_id });
  if (error || !data) return redirect({ href: `/exams/${examId}`, locale });
  const paper = data as Paper;
  const images = await signQuestionImages(paper.questions.map((q) => q.image_path));
  const questions: PaperQuestion[] = paper.questions.map((q) => ({
    id: q.id,
    points: Number(q.points),
    type: q.type as QuestionType,
    prompt: q.prompt,
    imageUrl: q.image_path ? (images.get(q.image_path) ?? null) : null,
    section: q.section,
    choices: q.choices ?? [],
    unit: q.unit,
    variables: q.variables,
    response: q.response,
  }));

  return (
    <ExamRunner
      attemptId={paper.attempt.id}
      examId={examId}
      title={paper.exam.title}
      deadline={paper.attempt.deadline_at}
      serverNow={paper.attempt.now}
      questions={questions}
    />
  );
}
