import { Suspense } from "react";
import type { Metadata } from "next";
import { Lightbulb, Lock } from "lucide-react";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ExerciseProgressButtons } from "@/components/assessments/exercise-progress";
import { RichText } from "@/components/content/rich-text";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { getViewer } from "@/lib/auth/session";
import { getCurriculum } from "@/lib/data/public";
import { createClient } from "@/lib/supabase/server";
import { localized } from "@/lib/utils";

const UUID = /^[0-9a-f-]{36}$/i;

export const metadata: Metadata = { robots: { index: false, follow: true } };

export default function ExercisePage({ params }: PageProps<"/[locale]/exercises/[exerciseId]">) {
  return (
    <Suspense fallback={<div className="mx-auto h-[70vh] max-w-3xl animate-pulse px-4 py-10" aria-busy />}>
      <ExerciseView params={params} />
    </Suspense>
  );
}

async function ExerciseView({ params }: { params: Promise<{ exerciseId: string }> }) {
  const { exerciseId } = await params;
  if (!UUID.test(exerciseId)) notFound();
  const [t, locale, viewer, curriculum] = await Promise.all([getTranslations(), getLocale(), getViewer(), getCurriculum()]);
  const supabase = await createClient();
  const { data: x } = await supabase
    .from("exercises")
    .select("id, title, statement, difficulty, level_id, subject_id, chapter_id, course_id, status, solution_visibility, solution_released_at, courses(title)")
    .eq("id", exerciseId)
    .maybeSingle();
  if (!x) notFound();
  const [{ data: solution }, { data: progress }, { data: chapter }] = await Promise.all([
    supabase.from("exercise_solutions").select("solution, hints").eq("exercise_id", exerciseId).maybeSingle(),
    viewer
      ? supabase.from("exercise_progress").select("status").eq("exercise_id", exerciseId).eq("student_id", viewer.id).maybeSingle()
      : Promise.resolve({ data: null }),
    x.chapter_id ? supabase.from("chapters").select("title_ar, title_fr, title_en").eq("id", x.chapter_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const level = curriculum?.levels.find((l) => l.id === x.level_id);
  const subject = curriculum?.subjects.find((s) => s.id === x.subject_id);
  const course = x.courses as unknown as { title: string } | null;
  const status = (progress?.status ?? null) as "attempted" | "solved" | "needs_help" | null;

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
      {x.status !== "published" ? <Alert className="mb-4">{t("practice.exercise.draft")}</Alert> : null}
      <nav className="mb-3 text-sm text-muted-foreground">
        <Link href="/exercises" className="hover:text-primary">
          {t("practice.exercises.title")}
        </Link>
        {course && x.course_id ? (
          <>
            {" · "}
            <Link href={`/courses/${x.course_id}`} className="hover:text-primary">
              {course.title}
            </Link>
          </>
        ) : null}
      </nav>
      <h1 className="text-2xl font-bold sm:text-3xl">{x.title}</h1>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <Badge variant="outline">{t(`assess.difficulty.${x.difficulty}`)}</Badge>
        {level ? <span>{localized(level, "name", locale)}</span> : null}
        {subject ? <span>· {localized(subject, "name", locale)}</span> : null}
        {chapter ? <span>· {localized(chapter, "title", locale)}</span> : null}
      </div>

      <article className="mt-6 rounded-2xl border bg-card p-5 sm:p-6">
        <h2 className="mb-3 text-lg font-semibold">{t("practice.exercise.statement")}</h2>
        <RichText source={x.statement} className="text-[17px]" />
      </article>

      <section className="mt-6 flex flex-col gap-4">
        {viewer ? (
          <ExerciseProgressButtons exerciseId={x.id} status={status} solutionLocked={!solution && x.solution_visibility === "after_attempt"} />
        ) : (
          <Alert>
            {t("practice.exercise.loginToTrack")}{" "}
            <Link href={`/login?next=${encodeURIComponent(`/exercises/${x.id}`)}`} className="font-semibold underline">
              {t("common.signIn")}
            </Link>
          </Alert>
        )}

        {solution ? (
          <>
            {solution.hints ? (
              <details className="rounded-2xl border bg-card p-4">
                <summary className="flex cursor-pointer items-center gap-2 font-semibold">
                  <Lightbulb aria-hidden className="size-5 text-warning" />
                  {t("practice.exercise.hints")}
                </summary>
                <div className="mt-3">
                  <RichText source={solution.hints} />
                </div>
              </details>
            ) : null}
            <details className="rounded-2xl border bg-card p-4" data-testid="solution">
              <summary className="cursor-pointer font-semibold">{t("practice.exercise.solution")}</summary>
              <div className="mt-3">
                <RichText source={solution.solution} className="text-[17px]" />
              </div>
            </details>
          </>
        ) : (
          <div className="flex items-start gap-3 rounded-2xl border border-dashed p-4 text-sm text-muted-foreground">
            <Lock aria-hidden className="mt-0.5 size-5 shrink-0" />
            <p>
              {x.solution_visibility === "on_release"
                ? t("practice.exercise.lockedRelease")
                : viewer
                  ? t("practice.exercise.lockedAttempt")
                  : t("practice.exercise.lockedLogin")}
            </p>
          </div>
        )}
      </section>

      <div className="mt-10 border-t pt-4">
        <Button asChild variant="outline">
          <Link href="/exercises">{t("practice.exercise.back")}</Link>
        </Button>
      </div>
    </div>
  );
}
