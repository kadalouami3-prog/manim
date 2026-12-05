import type { Metadata } from "next";
import { ArrowLeft, ArrowRight, BarChart3 } from "lucide-react";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ExamQuestions, ExamStatusPanel, type BankItem, type BuilderQuestion } from "@/components/assessments/exam-builder";
import { ExamForm, type ExamInitial } from "@/components/assessments/exam-form";
import { PageHeader } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { QuestionType } from "@/features/assessments/schemas";
import { Link } from "@/i18n/navigation";
import { localeDirection } from "@/i18n/routing";
import { requireArea } from "@/lib/auth/session";
import { getAuthoringContext } from "@/lib/data/assessments";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("assess.exam");
  return { title: t("editTitle") };
}

const UUID = /^[0-9a-f-]{36}$/i;

interface KeyRow {
  correct_choice_ids: string[];
  correct_boolean: boolean | null;
  accepted_answers: string[];
  numeric_answer: number | null;
  expression_answer: string | null;
}

/** Mirrors private.question_key_usable so the teacher sees problems before publishing. */
function keyMissing(type: QuestionType, key: KeyRow | null, choices: number): boolean {
  if (type === "essay") return false;
  if (!key) return true;
  switch (type) {
    case "single_choice":
      return key.correct_choice_ids.length !== 1 || choices < 2;
    case "multiple_choice":
      return key.correct_choice_ids.length < 1 || choices < 2;
    case "true_false":
      return key.correct_boolean === null;
    case "short_answer":
      return key.accepted_answers.length < 1;
    case "numeric":
      return key.numeric_answer === null;
    case "math_expression":
      return !key.expression_answer;
  }
}

export default async function ExamEditorPage({ params }: PageProps<"/[locale]/dashboard/teacher/exams/[examId]">) {
  const viewer = await requireArea("teacher");
  const { examId } = await params;
  if (!UUID.test(examId)) notFound();
  const t = await getTranslations();
  const locale = await getLocale();
  const supabase = await createClient();

  const { data: exam } = await supabase
    .from("exams")
    .select(
      "id, title, description, level_id, subject_id, chapter_id, course_id, kind, access_type, duration_minutes, max_attempts, opens_at, closes_at, shuffle_questions, shuffle_choices, review_mode, passing_score, status",
    )
    .eq("id", examId)
    .maybeSingle();
  if (!exam) notFound();

  const [{ data: items }, { data: bank }, { count: attempts }, ctx] = await Promise.all([
    supabase
      .from("exam_questions")
      .select(
        "id, question_id, points, sort_order, questions(type, prompt, question_answer_keys(correct_choice_ids, correct_boolean, accepted_answers, numeric_answer, expression_answer), question_choices(count))",
      )
      .eq("exam_id", examId)
      .order("sort_order")
      .order("id"),
    supabase
      .from("questions")
      .select("id, type, prompt, default_points, author_id")
      .eq("subject_id", exam.subject_id)
      .order("updated_at", { ascending: false })
      .limit(300),
    supabase.from("exam_attempts").select("id", { count: "exact", head: true }).eq("exam_id", examId),
    getAuthoringContext(viewer, locale),
  ]);

  const questions: BuilderQuestion[] = (items ?? []).map((row) => {
    const q = row.questions as unknown as {
      type: QuestionType;
      prompt: string;
      question_answer_keys: KeyRow | KeyRow[] | null;
      question_choices: { count: number }[];
    };
    const key = Array.isArray(q.question_answer_keys) ? (q.question_answer_keys[0] ?? null) : q.question_answer_keys;
    return {
      id: row.id,
      questionId: row.question_id,
      points: Number(row.points),
      type: q.type,
      prompt: q.prompt,
      keyMissing: keyMissing(q.type, key, q.question_choices?.[0]?.count ?? 0),
    };
  });
  const bankItems: BankItem[] = (bank ?? []).map((b) => ({
    id: b.id,
    type: b.type,
    prompt: b.prompt,
    points: Number(b.default_points),
    mine: b.author_id === viewer.id,
  }));
  const initial: ExamInitial = {
    id: exam.id,
    title: exam.title,
    description: exam.description,
    levelId: exam.level_id,
    subjectId: exam.subject_id,
    chapterId: exam.chapter_id ?? "",
    courseId: exam.course_id ?? "",
    kind: exam.kind,
    accessType: exam.access_type,
    durationMinutes: exam.duration_minutes,
    maxAttempts: exam.max_attempts,
    opensAt: exam.opens_at,
    closesAt: exam.closes_at,
    shuffleQuestions: exam.shuffle_questions,
    shuffleChoices: exam.shuffle_choices,
    reviewMode: exam.review_mode,
    passingScore: exam.passing_score === null ? null : Number(exam.passing_score),
  };
  const Back = localeDirection(locale) === "rtl" ? ArrowRight : ArrowLeft;

  return (
    <>
      <Button asChild variant="ghost" size="sm" className="mb-3 -ms-2">
        <Link href="/dashboard/teacher/exams">
          <Back aria-hidden />
          {t("assess.exams.title")}
        </Link>
      </Button>
      <PageHeader
        title={exam.title}
        actions={
          <Button asChild variant="outline">
            <Link href={`/dashboard/teacher/exams/${examId}/results`}>
              <BarChart3 aria-hidden />
              {t("assess.exams.results")}
            </Link>
          </Button>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="contents lg:flex lg:flex-col lg:gap-6">
          <Card className="order-2">
            <CardHeader>
              <CardTitle>{t("assess.builder.questions")}</CardTitle>
            </CardHeader>
            <CardContent>
              <ExamQuestions examId={examId} questions={questions} bank={bankItems} locked={(attempts ?? 0) > 0} />
            </CardContent>
          </Card>
          <Card className="order-3">
            <CardHeader>
              <CardTitle>{t("assess.exam.settings")}</CardTitle>
            </CardHeader>
            <CardContent>
              {ctx.curriculum ? (
                <ExamForm curriculum={ctx.curriculum} chapters={ctx.chapters} courses={ctx.courses} initial={initial} />
              ) : (
                <Alert variant="danger">{t("errors.genericText")}</Alert>
              )}
            </CardContent>
          </Card>
        </div>
        <div className="order-1 lg:order-none">
          <Card className="lg:sticky lg:top-20">
            <CardHeader>
              <CardTitle>{t("assess.builder.publishing")}</CardTitle>
            </CardHeader>
            <CardContent>
              <ExamStatusPanel examId={examId} status={exam.status} attempts={attempts ?? 0} />
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
