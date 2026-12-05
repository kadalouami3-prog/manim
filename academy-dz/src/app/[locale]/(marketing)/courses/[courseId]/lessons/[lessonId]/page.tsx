import { Suspense } from "react";
import type { Metadata } from "next";
import { ArrowLeft, ArrowRight, CheckCircle2, FileText, Link2, Lock } from "lucide-react";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { RichText } from "@/components/content/rich-text";
import { LessonVideo } from "@/components/content/lesson-video";
import { VideoEmbed } from "@/components/content/video-embed";
import { CompleteLessonButton } from "@/components/courses/learning-buttons";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { localeDirection } from "@/i18n/routing";
import { getViewer } from "@/lib/auth/session";
import { getCourseView, getCourseViewAsViewer, type CourseView } from "@/lib/data/courses";
import { createClient } from "@/lib/supabase/server";
import { cn, formatNumber } from "@/lib/utils";
import { resumePoint } from "@/lib/video-tracking";

const UUID = /^[0-9a-f-]{36}$/i;

export const metadata: Metadata = { robots: { index: false, follow: true } };

export default function LessonPage({ params }: PageProps<"/[locale]/courses/[courseId]/lessons/[lessonId]">) {
  return (
    <Suspense fallback={<div className="mx-auto h-[70vh] max-w-[1240px] animate-pulse px-4 py-10" aria-busy />}>
      <LessonView params={params} />
    </Suspense>
  );
}

async function LessonView({ params }: { params: Promise<{ courseId: string; lessonId: string }> }) {
  const { courseId, lessonId } = await params;
  if (!UUID.test(courseId) || !UUID.test(lessonId)) notFound();
  const viewer = await getViewer();
  let view: CourseView | null = await getCourseView(courseId, { signedIn: Boolean(viewer) });
  // Teachers opening a draft lesson of a published course: read with their own rights.
  if (view && viewer && !view.lessons.some((l) => l.id === lessonId)) view = await getCourseViewAsViewer(courseId);
  const index = view?.lessons.findIndex((l) => l.id === lessonId) ?? -1;
  if (!view || index < 0) notFound();
  const lesson = view.lessons[index];

  const supabase = await createClient();
  const [{ data: content }, { data: canView }, { data: canAccess }, { data: resources }, progress, { data: here }, t, locale] = await Promise.all([
    supabase.from("lesson_contents").select("body, video_provider, video_ref").eq("lesson_id", lessonId).maybeSingle(),
    supabase.rpc("can_view_lesson_content", { _lesson_id: lessonId }),
    supabase.rpc("can_access_course", { _course_id: courseId }),
    supabase.from("resources").select("id, title, kind").eq("lesson_id", lessonId).order("sort_order"),
    viewer
      ? supabase.from("lesson_progress").select("lesson_id").eq("course_id", courseId).eq("student_id", viewer.id).eq("status", "completed")
      : Promise.resolve({ data: [] as { lesson_id: string }[] }),
    viewer
      ? supabase.from("lesson_progress").select("position_seconds").eq("student_id", viewer.id).eq("lesson_id", lessonId).maybeSingle()
      : Promise.resolve({ data: null }),
    getTranslations(),
    getLocale(),
  ]);
  const completed = new Set((progress.data ?? []).map((p) => p.lesson_id as string));
  const prev = view.lessons[index - 1];
  const next = view.lessons[index + 1];
  const href = (id: string) => `/courses/${courseId}/lessons/${id}`;
  const rtl = localeDirection(locale) === "rtl";
  const Prev = rtl ? ArrowRight : ArrowLeft;
  const Next = rtl ? ArrowLeft : ArrowRight;
  const isOpen = (l: CourseView["lessons"][number]) => canAccess === true || l.is_free_preview;

  return (
    <div className="mx-auto max-w-[1240px] px-4 py-6 sm:px-6 sm:py-10">
      <div className="grid gap-8 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <aside className="order-last lg:order-first">
          <nav aria-label={t("lesson.outline")} className="rounded-2xl border bg-card lg:sticky lg:top-20">
            <Link href={`/courses/${courseId}`} className="block border-b px-4 py-3 font-semibold hover:text-primary">
              {view.course.title}
            </Link>
            <ol className="max-h-[60vh] overflow-y-auto py-1">
              {view.lessons.map((l, i) => (
                <li key={l.id}>
                  <Link
                    href={href(l.id)}
                    aria-current={l.id === lessonId ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-2 px-4 py-2 text-sm hover:bg-surface",
                      l.id === lessonId && "bg-ink-50 font-semibold text-ink-800 dark:bg-ink-900/60 dark:text-ink-100",
                    )}
                  >
                    {completed.has(l.id) ? (
                      <CheckCircle2 aria-label={t("lesson.completed")} className="size-4 shrink-0 text-success" />
                    ) : (
                      <span className="w-4 shrink-0 text-center text-xs text-muted-foreground">{i + 1}</span>
                    )}
                    <span className="min-w-0 flex-1">{l.title}</span>
                    {!isOpen(l) ? <Lock aria-label={t("course.locked")} className="size-3.5 shrink-0 text-muted-foreground" /> : null}
                  </Link>
                </li>
              ))}
            </ol>
          </nav>
        </aside>

        <article className="min-w-0">
          {lesson.status !== "published" || view.course.status !== "published" ? <Alert className="mb-4">{t("lesson.draft")}</Alert> : null}
          <p className="text-sm text-muted-foreground">
            {formatNumber(locale, index + 1)} / {formatNumber(locale, view.lessons.length)}
            {lesson.duration_seconds ? ` · ${t("lesson.minutes", { count: Math.round(lesson.duration_seconds / 60) })}` : ""}
          </p>
          <h1 className="mt-1 text-2xl font-bold sm:text-3xl">{lesson.title}</h1>

          {canView !== true ? (
            <div className="mt-6 flex flex-col items-start gap-3 rounded-2xl border bg-card p-6">
              <Lock aria-hidden className="size-8 text-muted-foreground" />
              <h2 className="text-lg font-semibold">{t("lesson.lockedTitle")}</h2>
              <p className="text-muted-foreground">{viewer ? t("lesson.lockedText") : t("lesson.lockedLogin")}</p>
              {viewer ? (
                <Button asChild>
                  <Link href={`/courses/${courseId}`}>{t("lesson.backToCourse")}</Link>
                </Button>
              ) : (
                <Button asChild>
                  <Link href={`/login?next=${encodeURIComponent(href(lessonId))}`}>{t("common.signIn")}</Link>
                </Button>
              )}
            </div>
          ) : (
            <div className="mt-6 flex flex-col gap-6">
              {content?.video_provider && content.video_ref ? (
                viewer ? (
                  <LessonVideo
                    provider={content.video_provider}
                    videoRef={content.video_ref}
                    title={lesson.title}
                    courseId={courseId}
                    lessonId={lessonId}
                    start={resumePoint(here?.position_seconds ?? 0, lesson.duration_seconds)}
                  />
                ) : (
                  <VideoEmbed provider={content.video_provider} videoRef={content.video_ref} title={lesson.title} />
                )
              ) : null}
              {content?.body ? <RichText source={content.body} className="text-[17px]" /> : null}
              {resources && resources.length > 0 ? (
                <section aria-labelledby="lesson-files" className="rounded-2xl border bg-card p-4">
                  <h2 id="lesson-files" className="mb-2 font-semibold">
                    {t("lesson.resources")}
                  </h2>
                  <ul className="flex flex-col gap-1">
                    {resources.map((r) => (
                      <li key={r.id}>
                        <a href={`/api/resources/${r.id}`} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded-lg px-2 py-2 hover:bg-surface">
                          {r.kind === "link" ? <Link2 aria-hidden className="size-5 text-primary" /> : <FileText aria-hidden className="size-5 text-primary" />}
                          <span className="flex-1 font-medium">{r.title}</span>
                          <span className="text-sm text-primary">{r.kind === "link" ? t("lesson.openLink") : t("lesson.download")}</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
              {viewer ? (
                completed.has(lessonId) ? (
                  <p className="flex items-center gap-2 font-medium text-success">
                    <CheckCircle2 aria-hidden className="size-5" />
                    {t("lesson.completed")}
                  </p>
                ) : (
                  <div>
                    <CompleteLessonButton courseId={courseId} lessonId={lessonId} nextHref={next ? href(next.id) : null} />
                  </div>
                )
              ) : null}
            </div>
          )}

          <nav className="mt-10 flex flex-wrap justify-between gap-2 border-t pt-4" aria-label={t("lesson.outline")}>
            {prev ? (
              <Button asChild variant="outline">
                <Link href={href(prev.id)}>
                  <Prev aria-hidden />
                  {t("lesson.previous")}
                </Link>
              </Button>
            ) : (
              <span />
            )}
            {next ? (
              <Button asChild variant="outline">
                <Link href={href(next.id)}>
                  {t("lesson.next")}
                  <Next aria-hidden />
                </Link>
              </Button>
            ) : (
              <Button asChild variant="ghost">
                <Link href={`/courses/${courseId}`}>{t("lesson.backToCourse")}</Link>
              </Button>
            )}
          </nav>
        </article>
      </div>
    </div>
  );
}
