import type { Metadata } from "next";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { CourseAssessments } from "@/components/assessments/course-assessments";
import { CourseForm } from "@/components/courses/course-form";
import { CourseStatusPanel, CoverUploader } from "@/components/courses/course-tools";
import { OutlineEditor, type OutlineLesson, type OutlineSection } from "@/components/courses/outline-editor";
import { STATUS_VARIANT, type CourseStatus } from "@/components/courses/status";
import { PageHeader } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { localeDirection } from "@/i18n/routing";
import { requireArea } from "@/lib/auth/session";
import { getCurriculum, getPublicSettings } from "@/lib/data/public";
import { coverUrl } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("teacherCourses");
  return { title: t("title") };
}

const UUID = /^[0-9a-f-]{36}$/i;

export default async function CourseEditorPage({ params }: PageProps<"/[locale]/dashboard/teacher/courses/[courseId]">) {
  await requireArea("teacher");
  const { courseId } = await params;
  if (!UUID.test(courseId)) notFound();
  const t = await getTranslations();
  const locale = await getLocale();
  const supabase = await createClient();

  const [{ data: course }, { data: streams }, { data: sections }, { data: lessons }, { data: review }, curriculum, settings] = await Promise.all([
    supabase
      .from("courses")
      .select("id, title, subtitle, level_id, subject_id, description, access_type, included_in_subscription, price_dzd, tags, status, cover_path")
      .eq("id", courseId)
      .maybeSingle(),
    supabase.from("course_streams").select("stream_id").eq("course_id", courseId),
    supabase.from("course_sections").select("id, title").eq("course_id", courseId).order("sort_order").order("created_at"),
    supabase
      .from("lessons")
      .select("id, title, section_id, status, is_free_preview, has_video")
      .eq("course_id", courseId)
      .order("sort_order")
      .order("created_at"),
    supabase
      .from("review_requests")
      .select("status, reviewer_note")
      .eq("course_id", courseId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    getCurriculum(),
    getPublicSettings(),
  ]);
  if (!course) notFound();

  const status = course.status as CourseStatus;
  const Back = localeDirection(locale) === "rtl" ? ArrowRight : ArrowLeft;

  return (
    <>
      <Button asChild variant="ghost" size="sm" className="mb-3 -ms-2">
        <Link href="/dashboard/teacher/courses">
          <Back aria-hidden />
          {t("teacherCourses.editor.back")}
        </Link>
      </Button>
      <PageHeader title={course.title} actions={<Badge variant={STATUS_VARIANT[status]}>{t(`courses.status.${status}`)}</Badge>} />

      {/* Phones: status first, then outline, details and cover (columns dissolve below lg). */}
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
        <div className="contents min-w-0 lg:flex lg:flex-col lg:gap-5">
          <Card className="order-2 min-w-0 lg:order-none">
            <CardHeader>
              <CardTitle>{t("teacherCourses.editor.outline")}</CardTitle>
            </CardHeader>
            <CardContent>
              <OutlineEditor courseId={course.id} sections={(sections ?? []) as OutlineSection[]} lessons={(lessons ?? []) as OutlineLesson[]} />
            </CardContent>
          </Card>
          <Card className="order-2 min-w-0 lg:order-none">
            <CardHeader>
              <CardTitle>{t("teacherCourses.editor.assessments")}</CardTitle>
            </CardHeader>
            <CardContent>
              <CourseAssessments courseId={course.id} />
            </CardContent>
          </Card>
          <Card className="order-3 min-w-0 lg:order-none">
            <CardHeader>
              <CardTitle>{t("teacherCourses.editor.details")}</CardTitle>
            </CardHeader>
            <CardContent>
              {curriculum ? (
                <CourseForm
                  curriculum={curriculum}
                  initial={{
                    id: course.id,
                    title: course.title,
                    subtitle: course.subtitle,
                    levelId: course.level_id,
                    subjectId: course.subject_id,
                    streamIds: (streams ?? []).map((s) => s.stream_id),
                    description: course.description,
                    accessType: course.access_type,
                    included: course.included_in_subscription,
                    price: course.price_dzd,
                    tags: course.tags ?? [],
                  }}
                />
              ) : (
                <Alert variant="danger">{t("errors.genericText")}</Alert>
              )}
            </CardContent>
          </Card>
        </div>
        <div className="contents lg:flex lg:flex-col lg:gap-5">
          <Card className="order-1 lg:order-none">
            <CardHeader>
              <CardTitle>{t("teacherCourses.editor.status")}</CardTitle>
            </CardHeader>
            <CardContent>
              <CourseStatusPanel
                courseId={course.id}
                status={status}
                requireReview={settings.requireReview}
                rejectionNote={review?.status === "rejected" ? review.reviewer_note : null}
              />
            </CardContent>
          </Card>
          <Card className="order-4 lg:order-none">
            <CardHeader>
              <CardTitle>{t("teacherCourses.editor.cover")}</CardTitle>
            </CardHeader>
            <CardContent>
              <CoverUploader courseId={course.id} url={coverUrl(course.cover_path)} />
            </CardContent>
          </Card>
        </div>
      </div>
    </>
  );
}
