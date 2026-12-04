import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { BackLink } from "@/components/assessments/back-link";
import { ExamForm } from "@/components/assessments/exam-form";
import { ExamQuestions, type BankItem, type ExamQuestionItem } from "@/components/assessments/exam-questions";
import { PageHeader } from "@/components/dashboard/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toAlgiersInput, type QuestionType } from "@/features/assessments/schemas";
import { requireArea } from "@/lib/auth/session";
import { loadCourseContext } from "@/lib/data/assessments";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("exams.form");
  return { title: t("editTitle") };
}

const UUID = /^[0-9a-f-]{36}$/i;

export default async function EditExamPage({ params }: PageProps<"/[locale]/dashboard/teacher/courses/[courseId]/exams/[examId]">) {
  const viewer = await requireArea("teacher");
  const { courseId, examId } = await params;
  if (!UUID.test(courseId) || !UUID.test(examId)) notFound();
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  const supabase = await createClient();
  const [ctx, { data: exam }, { data: rows }, { count: attempts }] = await Promise.all([
    loadCourseContext(courseId, locale),
    supabase.from("exams").select("*").eq("id", examId).eq("course_id", courseId).maybeSingle(),
    supabase.from("exam_questions").select("id, points, sort_order, question_id, questions(type, prompt)").eq("exam_id", examId).order("sort_order"),
    supabase.from("exam_attempts").select("id", { count: "exact", head: true }).eq("exam_id", examId),
  ]);
  if (!ctx || !exam) notFound();

  // The bank: the teacher's own questions plus shared ones, for this level and subject.
  const { data: bankRows } = await supabase
    .from("questions")
    .select("id, type, prompt, default_points, is_shared, author_id")
    .eq("subject_id", ctx.course.subject_id)
    .or(`level_id.eq.${ctx.course.level_id},level_id.is.null`)
    .order("updated_at", { ascending: false })
    .limit(300);

  const items: ExamQuestionItem[] = (rows ?? []).map((r) => {
    const q = r.questions as unknown as { type: QuestionType; prompt: string };
    return { id: r.id, questionId: r.question_id, points: Number(r.points), type: q.type, prompt: q.prompt };
  });
  const bank: BankItem[] = (bankRows ?? []).map((b) => ({
    id: b.id,
    type: b.type as QuestionType,
    prompt: b.prompt,
    points: Number(b.default_points),
    shared: b.author_id !== viewer.id,
  }));
  const returnTo = `/dashboard/teacher/courses/${courseId}/exams/${examId}`;
  const newQuestionHref = `/dashboard/teacher/questions/new?level=${ctx.course.level_id}&subject=${ctx.course.subject_id}&returnTo=${encodeURIComponent(returnTo)}`;

  return (
    <>
      <BackLink href={`/dashboard/teacher/courses/${courseId}`}>{ctx.course.title}</BackLink>
      <PageHeader
        title={exam.title}
        actions={<Badge variant={exam.status === "published" ? "success" : "warning"}>{t(`courses.status.${exam.status}`)}</Badge>}
      />
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-start">
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>{t("exams.questions.title")}</CardTitle>
          </CardHeader>
          <CardContent>
            <ExamQuestions examId={examId} items={items} bank={bank} locked={(attempts ?? 0) > 0} newQuestionHref={newQuestionHref} />
          </CardContent>
        </Card>
        <Card className="min-w-0 max-lg:order-first">
          <CardHeader>
            <CardTitle>{t("exams.form.settings")}</CardTitle>
          </CardHeader>
          <CardContent>
            <ExamForm
              questionCount={items.length}
              chapters={ctx.chapters}
              initial={{
                id: exam.id,
                courseId,
                title: exam.title,
                description: exam.description ?? "",
                kind: exam.kind,
                chapterId: exam.chapter_id,
                durationMinutes: exam.duration_minutes?.toString() ?? "",
                opensAt: toAlgiersInput(exam.opens_at),
                closesAt: toAlgiersInput(exam.closes_at),
                maxAttempts: exam.max_attempts?.toString() ?? "",
                shuffleQuestions: exam.shuffle_questions,
                shuffleChoices: exam.shuffle_choices,
                reviewMode: exam.review_mode,
                passingScore: exam.passing_score == null ? "" : String(Math.round(Number(exam.passing_score))),
                published: exam.status === "published",
              }}
            />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
