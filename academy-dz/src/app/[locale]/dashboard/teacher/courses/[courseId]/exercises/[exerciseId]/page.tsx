import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { BackLink } from "@/components/assessments/back-link";
import { ExerciseForm } from "@/components/assessments/exercise-form";
import { PageHeader } from "@/components/dashboard/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { requireArea } from "@/lib/auth/session";
import { loadCourseContext } from "@/lib/data/assessments";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("exercises.form");
  return { title: t("editTitle") };
}

const UUID = /^[0-9a-f-]{36}$/i;

export default async function EditExercisePage({ params }: PageProps<"/[locale]/dashboard/teacher/courses/[courseId]/exercises/[exerciseId]">) {
  await requireArea("teacher");
  const { courseId, exerciseId } = await params;
  if (!UUID.test(courseId) || !UUID.test(exerciseId)) notFound();
  const locale = await getLocale();
  const supabase = await createClient();
  const [ctx, { data: x }, { data: solution }] = await Promise.all([
    loadCourseContext(courseId, locale),
    supabase
      .from("exercises")
      .select("id, title, statement, difficulty, lesson_id, chapter_id, solution_visibility, solution_released_at, status")
      .eq("id", exerciseId)
      .eq("course_id", courseId)
      .maybeSingle(),
    supabase.from("exercise_solutions").select("solution, hints").eq("exercise_id", exerciseId).maybeSingle(),
  ]);
  if (!ctx || !x) notFound();
  return (
    <>
      <BackLink href={`/dashboard/teacher/courses/${courseId}`}>{ctx.course.title}</BackLink>
      <PageHeader title={x.title} />
      <Card>
        <CardContent className="pt-5">
          <ExerciseForm
            initial={{
              id: x.id,
              courseId,
              title: x.title,
              statement: x.statement,
              solution: solution?.solution ?? "",
              hints: solution?.hints ?? "",
              difficulty: x.difficulty,
              lessonId: x.lesson_id,
              chapterId: x.chapter_id,
              visibility: x.solution_visibility,
              released: Boolean(x.solution_released_at),
              published: x.status === "published",
            }}
            lessons={ctx.lessons}
            chapters={ctx.chapters}
          />
        </CardContent>
      </Card>
    </>
  );
}
