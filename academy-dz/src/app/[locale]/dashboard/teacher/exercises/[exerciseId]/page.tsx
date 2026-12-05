import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ExerciseForm, type ExerciseInitial } from "@/components/assessments/exercise-form";
import { PageHeader } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { requireArea } from "@/lib/auth/session";
import { getAuthoringContext } from "@/lib/data/assessments";
import { createClient } from "@/lib/supabase/server";
import { formatNumber } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("assess.exercise");
  return { title: t("editTitle") };
}

const UUID = /^[0-9a-f-]{36}$/i;

export default async function EditExercisePage({ params }: PageProps<"/[locale]/dashboard/teacher/exercises/[exerciseId]">) {
  const viewer = await requireArea("teacher");
  const { exerciseId } = await params;
  if (!UUID.test(exerciseId)) notFound();
  const t = await getTranslations();
  const locale = await getLocale();
  const supabase = await createClient();
  const [{ data: x }, { data: solution }, { data: progress }, ctx] = await Promise.all([
    supabase
      .from("exercises")
      .select("id, title, level_id, subject_id, chapter_id, course_id, difficulty, access_type, solution_visibility, solution_released_at, statement, tags, status")
      .eq("id", exerciseId)
      .maybeSingle(),
    supabase.from("exercise_solutions").select("solution, hints").eq("exercise_id", exerciseId).maybeSingle(),
    supabase.rpc("get_exercise_stats", { _exercise_id: exerciseId }).maybeSingle(),
    getAuthoringContext(viewer, locale),
  ]);
  if (!x) notFound();
  const initial: ExerciseInitial = {
    id: x.id,
    title: x.title,
    levelId: x.level_id,
    subjectId: x.subject_id,
    chapterId: x.chapter_id ?? "",
    courseId: x.course_id ?? "",
    difficulty: x.difficulty,
    accessType: x.access_type,
    solutionVisibility: x.solution_visibility,
    solutionReleased: Boolean(x.solution_released_at),
    statement: x.statement,
    hints: solution?.hints ?? "",
    solution: solution?.solution ?? "",
    tags: x.tags ?? [],
    status: x.status,
  };
  const stats = progress as { attempted: number; solved: number; needs_help: number } | null;

  return (
    <>
      <PageHeader title={x.title} subtitle={t("assess.exercise.editTitle")} />
      {stats && Number(stats.attempted) > 0 ? (
        <p className="mb-4 text-sm text-muted-foreground">
          {t("assess.exercise.stats", {
            solved: formatNumber(locale, Number(stats.solved)),
            attempted: formatNumber(locale, Number(stats.attempted)),
            help: formatNumber(locale, Number(stats.needs_help)),
          })}
        </p>
      ) : null}
      {ctx.curriculum ? (
        <ExerciseForm curriculum={ctx.curriculum} chapters={ctx.chapters} courses={ctx.courses} initial={initial} />
      ) : (
        <Alert variant="danger">{t("errors.genericText")}</Alert>
      )}
    </>
  );
}
