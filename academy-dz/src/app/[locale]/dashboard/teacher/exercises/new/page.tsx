import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { ExerciseForm } from "@/components/assessments/exercise-form";
import { PageHeader } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { requireArea } from "@/lib/auth/session";
import { getAuthoringContext } from "@/lib/data/assessments";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("assess.exercise");
  return { title: t("newTitle") };
}

export default async function NewExercisePage() {
  const viewer = await requireArea("teacher");
  const t = await getTranslations();
  const ctx = await getAuthoringContext(viewer, await getLocale());
  return (
    <>
      <PageHeader title={t("assess.exercise.newTitle")} subtitle={t("assess.exercise.newSubtitle")} />
      {ctx.curriculum ? (
        <ExerciseForm curriculum={ctx.curriculum} chapters={ctx.chapters} courses={ctx.courses} />
      ) : (
        <Alert variant="danger">{t("errors.genericText")}</Alert>
      )}
    </>
  );
}
