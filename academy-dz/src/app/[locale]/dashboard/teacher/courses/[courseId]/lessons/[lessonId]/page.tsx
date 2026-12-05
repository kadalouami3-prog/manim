import type { Metadata } from "next";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { LessonForm } from "@/components/courses/lesson-form";
import { ResourceManager, type ResourceItem } from "@/components/courses/resource-manager";
import { PageHeader } from "@/components/dashboard/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { localeDirection } from "@/i18n/routing";
import { requireArea } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { localized } from "@/lib/utils";
import { watchUrl } from "@/lib/video";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("teacherCourses");
  return { title: t("title") };
}

const UUID = /^[0-9a-f-]{36}$/i;

export default async function LessonEditorPage({ params }: PageProps<"/[locale]/dashboard/teacher/courses/[courseId]/lessons/[lessonId]">) {
  await requireArea("teacher");
  const { courseId, lessonId } = await params;
  if (!UUID.test(courseId) || !UUID.test(lessonId)) notFound();
  const t = await getTranslations();
  const locale = await getLocale();
  const supabase = await createClient();

  const [{ data: course }, { data: lesson }, { data: content }, { data: sections }, { data: resources }] = await Promise.all([
    supabase.from("courses").select("id, title, level_id, subject_id").eq("id", courseId).maybeSingle(),
    supabase
      .from("lessons")
      .select("id, title, summary, section_id, chapter_id, duration_seconds, status, is_free_preview")
      .eq("id", lessonId)
      .eq("course_id", courseId)
      .maybeSingle(),
    supabase.from("lesson_contents").select("body, video_provider, video_ref").eq("lesson_id", lessonId).maybeSingle(),
    supabase.from("course_sections").select("id, title").eq("course_id", courseId).order("sort_order"),
    supabase.from("resources").select("id, title, kind, external_url, size_bytes").eq("lesson_id", lessonId).order("sort_order"),
  ]);
  if (!course || !lesson) notFound();

  const { data: chapters } = await supabase
    .from("chapters")
    .select("id, title_ar, title_fr, title_en")
    .eq("level_id", course.level_id)
    .eq("subject_id", course.subject_id)
    .order("sort_order");
  const Back = localeDirection(locale) === "rtl" ? ArrowRight : ArrowLeft;

  return (
    <>
      <Button asChild variant="ghost" size="sm" className="mb-3 -ms-2">
        <Link href={`/dashboard/teacher/courses/${courseId}`}>
          <Back aria-hidden />
          {course.title}
        </Link>
      </Button>
      <PageHeader title={lesson.title} />
      <div className="flex flex-col gap-5">
        <Card>
          <CardContent className="pt-5">
            <LessonForm
              initial={{
                id: lesson.id,
                courseId,
                title: lesson.title,
                summary: lesson.summary,
                sectionId: lesson.section_id,
                chapterId: lesson.chapter_id,
                durationMinutes: lesson.duration_seconds == null ? null : Math.round(lesson.duration_seconds / 60),
                published: lesson.status === "published",
                freePreview: lesson.is_free_preview,
                body: content?.body ?? "",
                videoUrl: content?.video_provider && content.video_ref ? watchUrl(content.video_provider, content.video_ref) : "",
              }}
              sections={sections ?? []}
              chapters={(chapters ?? []).map((c) => ({ id: c.id, title: localized(c, "title", locale) }))}
            />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{t("teacherCourses.lesson.resources")}</CardTitle>
          </CardHeader>
          <CardContent>
            <ResourceManager courseId={courseId} lessonId={lessonId} resources={(resources ?? []) as ResourceItem[]} />
          </CardContent>
        </Card>
      </div>
    </>
  );
}
