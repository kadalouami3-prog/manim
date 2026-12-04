import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { CourseForm } from "@/components/courses/course-form";
import { PageHeader } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import { requireArea } from "@/lib/auth/session";
import { getCurriculum } from "@/lib/data/public";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("teacherCourses.form");
  return { title: t("newTitle") };
}

export default async function NewCoursePage() {
  await requireArea("teacher");
  const t = await getTranslations();
  const curriculum = await getCurriculum();
  return (
    <>
      <PageHeader title={t("teacherCourses.form.newTitle")} subtitle={t("teacherCourses.form.newSubtitle")} />
      {curriculum ? (
        <Card className="max-w-3xl">
          <CardContent className="pt-5">
            <CourseForm curriculum={curriculum} />
          </CardContent>
        </Card>
      ) : (
        <Alert variant="danger">{t("errors.genericText")}</Alert>
      )}
    </>
  );
}
