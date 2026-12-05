import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { BackLink } from "@/components/assessments/back-link";
import { ExamForm } from "@/components/assessments/exam-form";
import { PageHeader } from "@/components/dashboard/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { requireArea } from "@/lib/auth/session";
import { loadCourseContext } from "@/lib/data/assessments";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("exams.form");
  return { title: t("newTitle") };
}

const UUID = /^[0-9a-f-]{36}$/i;

export default async function NewExamPage({ params }: PageProps<"/[locale]/dashboard/teacher/courses/[courseId]/exams/new">) {
  await requireArea("teacher");
  const { courseId } = await params;
  if (!UUID.test(courseId)) notFound();
  const [t, locale] = await Promise.all([getTranslations("exams.form"), getLocale()]);
  const ctx = await loadCourseContext(courseId, locale);
  if (!ctx) notFound();
  return (
    <>
      <BackLink href={`/dashboard/teacher/courses/${courseId}`}>{ctx.course.title}</BackLink>
      <PageHeader title={t("newTitle")} subtitle={t("newSubtitle")} />
      <Card>
        <CardContent className="pt-5">
          <ExamForm
            questionCount={0}
            chapters={ctx.chapters}
            initial={{
              id: null,
              courseId,
              title: "",
              description: "",
              kind: "quiz",
              chapterId: null,
              durationMinutes: "",
              opensAt: "",
              closesAt: "",
              maxAttempts: "",
              shuffleQuestions: false,
              shuffleChoices: false,
              reviewMode: "immediate",
              passingScore: "",
              published: false,
            }}
          />
        </CardContent>
      </Card>
    </>
  );
}
