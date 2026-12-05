import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { ExamForm } from "@/components/assessments/exam-form";
import { PageHeader } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { requireArea } from "@/lib/auth/session";
import { getAuthoringContext } from "@/lib/data/assessments";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("assess.exam");
  return { title: t("newTitle") };
}

export default async function NewExamPage() {
  const viewer = await requireArea("teacher");
  const t = await getTranslations();
  const ctx = await getAuthoringContext(viewer, await getLocale());
  return (
    <>
      <PageHeader title={t("assess.exam.newTitle")} subtitle={t("assess.exam.newSubtitle")} />
      {ctx.curriculum ? (
        <ExamForm curriculum={ctx.curriculum} chapters={ctx.chapters} courses={ctx.courses} />
      ) : (
        <Alert variant="danger">{t("errors.genericText")}</Alert>
      )}
    </>
  );
}
