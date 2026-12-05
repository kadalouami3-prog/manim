import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { QuestionEditor } from "@/components/assessments/question-editor";
import { PageHeader } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { requireArea } from "@/lib/auth/session";
import { getAuthoringContext } from "@/lib/data/assessments";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("assess.question");
  return { title: t("newTitle") };
}

const UUID = /^[0-9a-f-]{36}$/i;

export default async function NewQuestionPage({ searchParams }: PageProps<"/[locale]/dashboard/teacher/questions/new">) {
  const viewer = await requireArea("teacher");
  const t = await getTranslations();
  const locale = await getLocale();
  const sp = await searchParams;
  const examParam = typeof sp.exam === "string" && UUID.test(sp.exam) ? sp.exam : undefined;
  const [ctx, exam] = await Promise.all([
    getAuthoringContext(viewer, locale),
    examParam
      ? (await createClient()).from("exams").select("id, title, level_id, subject_id, chapter_id").eq("id", examParam).maybeSingle().then((r) => r.data)
      : Promise.resolve(null),
  ]);
  const backHref = exam ? `/dashboard/teacher/exams/${exam.id}` : "/dashboard/teacher/questions";

  return (
    <>
      <PageHeader title={t("assess.question.newTitle")} subtitle={exam ? t("assess.question.forExam", { title: exam.title }) : t("assess.question.newSubtitle")} />
      {ctx.curriculum ? (
        <QuestionEditor
          curriculum={ctx.curriculum}
          chapters={ctx.chapters}
          viewerId={viewer.id}
          examId={exam?.id}
          defaultScope={exam ? { levelId: exam.level_id ?? "", subjectId: exam.subject_id, chapterId: exam.chapter_id ?? "" } : undefined}
          backHref={backHref}
        />
      ) : (
        <Alert variant="danger">{t("errors.genericText")}</Alert>
      )}
    </>
  );
}
