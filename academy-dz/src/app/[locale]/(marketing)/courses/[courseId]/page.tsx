import { Suspense } from "react";
import type { Metadata } from "next";
import { BookOpen, CheckCircle2, ClipboardList, Eye, Lock, PencilLine, PlayCircle, ShoppingCart, Video } from "lucide-react";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { RichText } from "@/components/content/rich-text";
import { EnrollButton } from "@/components/courses/learning-buttons";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { getViewer } from "@/lib/auth/session";
import { getCourseView, type CourseView } from "@/lib/data/courses";
import { getCurriculum } from "@/lib/data/public";
import { coverUrl } from "@/lib/storage";
import { createClient } from "@/lib/supabase/server";
import { formatNumber, localized } from "@/lib/utils";

const UUID = /^[0-9a-f-]{36}$/i;

export async function generateMetadata({ params }: PageProps<"/[locale]/courses/[courseId]">): Promise<Metadata> {
  const { courseId } = await params;
  const t = await getTranslations("catalog");
  if (!UUID.test(courseId)) return { title: t("title") };
  const view = await getCourseView(courseId, { signedIn: false }).catch(() => null);
  return view ? { title: view.course.title, description: view.course.subtitle ?? undefined } : { title: t("title") };
}

export default function CoursePage({ params }: PageProps<"/[locale]/courses/[courseId]">) {
  return (
    <Suspense fallback={<div className="mx-auto h-96 max-w-[1240px] animate-pulse px-4 py-10" aria-busy />}>
      <CourseDetail params={params} />
    </Suspense>
  );
}

interface Learner {
  signedIn: boolean;
  canAccess: boolean;
  enrolled: boolean;
  completed: Set<string>;
}

async function loadLearner(courseId: string): Promise<Learner> {
  const viewer = await getViewer();
  if (!viewer) return { signedIn: false, canAccess: false, enrolled: false, completed: new Set() };
  const supabase = await createClient();
  const [{ data: access }, { data: enrollment }, { data: progress }] = await Promise.all([
    supabase.rpc("can_access_course", { _course_id: courseId }),
    supabase.from("enrollments").select("status").eq("course_id", courseId).eq("student_id", viewer.id).eq("status", "active").maybeSingle(),
    supabase.from("lesson_progress").select("lesson_id").eq("course_id", courseId).eq("student_id", viewer.id).eq("status", "completed"),
  ]);
  return {
    signedIn: true,
    canAccess: access === true,
    enrolled: Boolean(enrollment),
    completed: new Set((progress ?? []).map((p) => p.lesson_id as string)),
  };
}

async function CourseDetail({ params }: { params: Promise<{ courseId: string }> }) {
  const { courseId } = await params;
  if (!UUID.test(courseId)) notFound();
  const viewer = await getViewer();
  const [view, learner, curriculum, t, locale] = await Promise.all([
    getCourseView(courseId, { signedIn: Boolean(viewer) }),
    loadLearner(courseId),
    getCurriculum(),
    getTranslations(),
    getLocale(),
  ]);
  if (!view) notFound();
  const { course } = view;
  const level = curriculum?.levels.find((l) => l.id === course.level_id);
  const subject = curriculum?.subjects.find((s) => s.id === course.subject_id);
  const streams = (curriculum?.streams ?? []).filter((s) => view.streamIds.includes(s.id));
  const cover = coverUrl(course.cover_path);
  const lessonHref = (id: string) => `/courses/${course.id}/lessons/${id}`;
  const first = view.lessons[0];
  const next = view.lessons.find((l) => !learner.completed.has(l.id)) ?? first;
  const done = view.lessons.filter((l) => learner.completed.has(l.id)).length;

  return (
    <div className="mx-auto max-w-[1240px] px-4 py-8 sm:px-6 sm:py-12">
      {course.status !== "published" ? <Alert className="mb-6">{t("course.previewNotice")}</Alert> : null}
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap gap-1.5">
            {level ? <Badge variant="outline">{localized(level, "name", locale)}</Badge> : null}
            {subject ? <Badge variant="outline">{localized(subject, "name", locale)}</Badge> : null}
            {course.access_type === "free" ? <Badge variant="success">{t("courses.access.free")}</Badge> : <Badge>{t("courses.access.premium")}</Badge>}
          </div>
          <h1 className="text-3xl font-bold sm:text-4xl">{course.title}</h1>
          {course.subtitle ? <p className="mt-2 text-lg text-muted-foreground">{course.subtitle}</p> : null}
          {view.teacherName ? <p className="mt-3 text-sm font-medium">{t("courses.by", { name: view.teacherName })}</p> : null}

          {course.description ? (
            <section className="mt-8" aria-labelledby="about">
              <h2 id="about" className="mb-3 text-xl font-bold">
                {t("course.about")}
              </h2>
              <RichText source={course.description} />
            </section>
          ) : null}

          <section className="mt-8" aria-labelledby="outline">
            <h2 id="outline" className="mb-3 text-xl font-bold">
              {t("course.outline")} <span className="text-sm font-normal text-muted-foreground">({t("courses.lessonsCount", { count: view.lessons.length })})</span>
            </h2>
            {view.lessons.length === 0 ? <p className="text-muted-foreground">{t("course.noLessons")}</p> : <Outline view={view} learner={learner} lessonHref={lessonHref} />}
          </section>

          <Practice courseId={course.id} />
        </div>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-20 lg:self-start">
          <div className="aspect-video overflow-hidden rounded-2xl border bg-notebook">
            {cover ? (
              // eslint-disable-next-line @next/next/no-img-element -- public storage image
              <img src={cover} alt="" className="size-full object-cover" />
            ) : (
              <div className="grid size-full place-items-center text-ink-300">
                <BookOpen aria-hidden className="size-12" />
              </div>
            )}
          </div>
          <div className="flex flex-col gap-3 rounded-2xl border bg-card p-4">
            {learner.enrolled ? (
              <>
                <p className="text-sm font-medium text-success">{t("course.enrolled")}</p>
                <p className="text-sm text-muted-foreground">{t("course.progress", { done: formatNumber(locale, done), total: formatNumber(locale, view.lessons.length) })}</p>
                {next ? (
                  <Button asChild size="lg">
                    <Link href={lessonHref(next.id)}>
                      <PlayCircle aria-hidden />
                      {t("course.continue")}
                    </Link>
                  </Button>
                ) : null}
              </>
            ) : !learner.signedIn ? (
              <>
                {course.access_type === "premium" ? <PremiumNote courseId={course.id} price={course.price_dzd} included={course.included_in_subscription} /> : null}
                <Button asChild size="lg">
                  <Link href={`/login?next=${encodeURIComponent(`/courses/${course.id}`)}`}>{t("course.loginToStart")}</Link>
                </Button>
              </>
            ) : learner.canAccess && course.status === "published" ? (
              <EnrollButton courseId={course.id} firstLessonHref={first ? lessonHref(first.id) : null} />
            ) : learner.canAccess ? (
              first ? (
                <Button asChild size="lg">
                  <Link href={lessonHref(first.id)}>
                    <PlayCircle aria-hidden />
                    {t("course.start")}
                  </Link>
                </Button>
              ) : null
            ) : (
              <PremiumNote courseId={course.id} price={course.price_dzd} included={course.included_in_subscription} />
            )}
            <dl className="mt-1 grid gap-2 border-t pt-3 text-sm empty:hidden">
              {streams.length ? (
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">{t("course.streams")}</dt>
                  <dd className="text-end font-medium">{streams.map((s) => localized(s, "name", locale)).join("، ")}</dd>
                </div>
              ) : null}
              {course.access_type === "premium" && course.included_in_subscription ? (
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">{t("courses.access.premium")}</dt>
                  <dd className="font-medium">{t("courses.included")}</dd>
                </div>
              ) : null}
            </dl>
          </div>
        </aside>
      </div>
    </div>
  );
}

async function PremiumNote({ courseId, price, included }: { courseId: string; price: number | null; included: boolean }) {
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  return (
    <div className="flex flex-col gap-2">
      <p className="font-semibold">{t("course.premiumTitle")}</p>
      {price !== null ? (
        <>
          <p className="text-2xl font-bold" data-testid="course-price">
            {t("billing.dzd", { amount: formatNumber(locale, price) })}
          </p>
          <Button asChild size="lg">
            <Link href={`/dashboard/billing/checkout?course=${courseId}`}>
              <ShoppingCart aria-hidden />
              {t("course.buy")}
            </Link>
          </Button>
        </>
      ) : null}
      {included || price === null ? (
        <>
          <p className="text-sm text-muted-foreground">{price !== null ? t("course.orSubscribe") : t("course.premiumText")}</p>
          <Button asChild variant="outline">
            <Link href="/#pricing">{t("course.premiumCta")}</Link>
          </Button>
        </>
      ) : null}
    </div>
  );
}

async function Outline({ view, learner, lessonHref }: { view: CourseView; learner: Learner; lessonHref: (id: string) => string }) {
  const t = await getTranslations();
  const groups = [
    ...view.sections.map((s) => ({ key: s.id, title: s.title, lessons: view.lessons.filter((l) => l.section_id === s.id) })),
    { key: "none", title: null as string | null, lessons: view.lessons.filter((l) => !l.section_id) },
  ].filter((g) => g.lessons.length > 0);
  let n = 0;
  return (
    <div className="flex flex-col gap-3">
      {groups.map((g) => (
        <div key={g.key} className="overflow-hidden rounded-2xl border bg-card">
          {g.title ? <h3 className="border-b bg-surface px-4 py-2.5 font-semibold">{g.title}</h3> : null}
          <ol className="divide-y">
            {g.lessons.map((lesson) => {
              n += 1;
              const open = learner.canAccess || lesson.is_free_preview;
              const done = learner.completed.has(lesson.id);
              return (
                <li key={lesson.id}>
                  <Link href={lessonHref(lesson.id)} className="flex items-center gap-3 px-4 py-3 hover:bg-surface">
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-ink-50 text-xs font-semibold text-ink-800 dark:bg-ink-900/60 dark:text-ink-100">
                      {done ? <CheckCircle2 aria-label={t("lesson.completed")} className="size-5 text-success" /> : n}
                    </span>
                    <span className="min-w-0 flex-1">{lesson.title}</span>
                    {lesson.status !== "published" ? <Badge variant="warning">{t("teacherCourses.editor.lessonDraft")}</Badge> : null}
                    {lesson.has_video ? <Video aria-label={t("teacherCourses.editor.video")} className="size-4 text-muted-foreground" /> : null}
                    {lesson.is_free_preview && !learner.canAccess ? (
                      <Badge variant="success">
                        <Eye aria-hidden className="size-3" />
                        {t("course.freePreview")}
                      </Badge>
                    ) : null}
                    {!open ? <Lock aria-label={t("course.locked")} className="size-4 text-muted-foreground" /> : null}
                  </Link>
                </li>
              );
            })}
          </ol>
        </div>
      ))}
    </div>
  );
}

/** Exercises and exams of the course that the visitor may see (RLS filters drafts and locked content). */
async function Practice({ courseId }: { courseId: string }) {
  const viewer = await getViewer();
  const supabase = await createClient();
  const [t, { data: exercises }, { data: exams }, progress] = await Promise.all([
    getTranslations(),
    supabase.from("exercises").select("id, title, difficulty, status").eq("course_id", courseId).order("sort_order").order("created_at"),
    supabase.from("exams").select("id, title, kind, duration_minutes, status").eq("course_id", courseId).order("created_at"),
    viewer
      ? supabase.from("exercise_progress").select("exercise_id, status").eq("student_id", viewer.id)
      : Promise.resolve({ data: [] as { exercise_id: string; status: string }[] }),
  ]);
  if (!exercises?.length && !exams?.length) return null;
  const solved = new Map((progress.data ?? []).map((p) => [p.exercise_id as string, p.status as string]));
  return (
    <div className="mt-8 grid gap-6 md:grid-cols-2">
      {exercises?.length ? (
        <section aria-labelledby="exercises">
          <h2 id="exercises" className="mb-3 text-xl font-bold">
            {t("exercises.heading")}
          </h2>
          <ul className="divide-y rounded-2xl border bg-card">
            {exercises.map((x) => (
              <li key={x.id}>
                <Link href={`/courses/${courseId}/exercises/${x.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-surface">
                  {solved.get(x.id) === "solved" ? (
                    <CheckCircle2 aria-label={t("exercises.student.status.solved")} className="size-5 shrink-0 text-success" />
                  ) : (
                    <PencilLine aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                  )}
                  <span className="min-w-0 flex-1">{x.title}</span>
                  {x.status !== "published" ? <Badge variant="warning">{t("teacherCourses.editor.lessonDraft")}</Badge> : null}
                  <Badge variant="outline">{t(`assess.difficulty.${x.difficulty}`)}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {exams?.length ? (
        <section aria-labelledby="exams">
          <h2 id="exams" className="mb-3 text-xl font-bold">
            {t("exams.heading")}
          </h2>
          <ul className="divide-y rounded-2xl border bg-card">
            {exams.map((e) => (
              <li key={e.id}>
                <Link href={`/courses/${courseId}/exams/${e.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-surface">
                  <ClipboardList aria-hidden className="size-5 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1">{e.title}</span>
                  {e.status !== "published" ? <Badge variant="warning">{t("teacherCourses.editor.lessonDraft")}</Badge> : null}
                  <Badge variant="outline">{e.duration_minutes ? t("examIntro.minutes", { count: e.duration_minutes }) : t(`assess.kinds.${e.kind}`)}</Badge>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
