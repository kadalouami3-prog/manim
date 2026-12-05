import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { BackLink } from "@/components/assessments/back-link";
import { ExerciseForm } from "@/components/assessments/exercise-form";
import { PageHeader } from "@/components/dashboard/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { requireArea } from "@/lib/auth/session";
import { loadCourseContext } from "@/lib/data/assessments";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("exercises.form");
  return { title: t("newTitle") };
}

const UUID = /^[0-9a-f-]{36}$/i;

export default async function NewExercisePage({ params }: PageProps<"/[locale]/dashboard/teacher/courses/[courseId]/exercises/new">) {
  await requireArea("teacher");
  const { courseId } = await params;
  if (!UUID.test(courseId)) notFound();
  const [t, locale] = await Promise.all([getTranslations("exercises.form"), getLocale()]);
  const ctx = await loadCourseContext(courseId, locale);
  if (!ctx) notFound();
  return (
    <>
      <BackLink href={`/dashboard/teacher/courses/${courseId}`}>{ctx.course.title}</BackLink>
      <PageHeader title={t("newTitle")} />
      <Card>
        <CardContent className="pt-5">
          <ExerciseForm
            initial={{
              id: null,
              courseId,
              title: "",
              statement: "",
              solution: "",
              hints: "",
              difficulty: "medium",
              lessonId: null,
              chapterId: null,
              visibility: "after_attempt",
              released: false,
              published: false,
            }}
            lessons={ctx.lessons}
            chapters={ctx.chapters}
          />
        </CardContent>
      </Card>
    </>
  );
}
