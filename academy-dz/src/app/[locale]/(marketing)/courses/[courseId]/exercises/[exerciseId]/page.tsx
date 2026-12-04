import { Suspense } from "react";
import type { Metadata } from "next";
import { Lightbulb, Lock } from "lucide-react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { BackLink } from "@/components/assessments/back-link";
import { ExerciseProgress } from "@/components/assessments/student-buttons";
import { RichText } from "@/components/content/rich-text";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { getViewer } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";

const UUID = /^[0-9a-f-]{36}$/i;

export const metadata: Metadata = { robots: { index: false, follow: true } };

export default function ExercisePage({ params }: PageProps<"/[locale]/courses/[courseId]/exercises/[exerciseId]">) {
  return (
    <Suspense fallback={<div className="mx-auto h-96 max-w-3xl animate-pulse px-4 py-10" aria-busy />}>
      <ExerciseView params={params} />
    </Suspense>
  );
}

async function ExerciseView({ params }: { params: Promise<{ courseId: string; exerciseId: string }> }) {
  const { courseId, exerciseId } = await params;
  if (!UUID.test(courseId) || !UUID.test(exerciseId)) notFound();
  const viewer = await getViewer();
  const t = await getTranslations();
  const supabase = await createClient();
  const [{ data: x }, { data: course }, { data: solution }] = await Promise.all([
    supabase
      .from("exercises")
      .select("id, title, statement, difficulty, status, solution_visibility, solution_released_at")
      .eq("id", exerciseId)
      .eq("course_id", courseId)
      .maybeSingle(),
    supabase.from("courses").select("id, title").eq("id", courseId).maybeSingle(),
    // RLS returns the solution only when can_view_exercise_solution allows it.
    supabase.from("exercise_solutions").select("solution, hints").eq("exercise_id", exerciseId).maybeSingle(),
  ]);
  if (!x || !course) notFound();
  const { data: progress } = viewer
    ? await supabase.from("exercise_progress").select("status").eq("exercise_id", exerciseId).eq("student_id", viewer.id).maybeSingle()
    : { data: null };

  const lockedText =
    x.solution_visibility === "on_release" ? t("exercises.student.lockedRelease") : viewer ? t("exercises.student.lockedAttempt") : t("exercises.student.lockedLogin");

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
      <BackLink href={`/courses/${courseId}`}>{course.title}</BackLink>
      {x.status !== "published" ? <Alert className="mb-5">{t("course.previewNotice")}</Alert> : null}
      <div className="mb-2 flex flex-wrap gap-1.5">
        <Badge variant="outline">{t(`assess.difficulty.${x.difficulty}`)}</Badge>
        {progress?.status ? <Badge variant={progress.status === "solved" ? "success" : "default"}>{t(`exercises.student.status.${progress.status}`)}</Badge> : null}
      </div>
      <h1 className="text-3xl font-bold">{x.title}</h1>

      <section className="mt-6 rounded-2xl border bg-card p-5" aria-labelledby="statement">
        <h2 id="statement" className="mb-3 text-lg font-bold">
          {t("exercises.student.statement")}
        </h2>
        <RichText source={x.statement} />
      </section>

      {solution?.hints ? (
        <details className="mt-4 rounded-2xl border bg-card p-5">
          <summary className="flex cursor-pointer items-center gap-2 font-semibold">
            <Lightbulb aria-hidden className="size-5 text-warning" />
            {t("exercises.student.hints")}
          </summary>
          <div className="mt-3">
            <RichText source={solution.hints} />
          </div>
        </details>
      ) : null}

      <div className="mt-6">
        {viewer ? (
          <ExerciseProgress exerciseId={exerciseId} status={(progress?.status as "attempted" | "solved" | "needs_help" | undefined) ?? null} hasSolution={x.solution_visibility !== "on_release"} />
        ) : (
          <Button asChild size="lg">
            <Link href={`/login?next=${encodeURIComponent(`/courses/${courseId}/exercises/${exerciseId}`)}`}>{t("exercises.student.loginToSolve")}</Link>
          </Button>
        )}
      </div>

      <section className="mt-6" aria-labelledby="solution">
        <h2 id="solution" className="mb-3 text-lg font-bold">
          {t("exercises.student.solution")}
        </h2>
        {solution?.solution ? (
          <div className="rounded-2xl border border-success/40 bg-card p-5">
            <RichText source={solution.solution} />
          </div>
        ) : (
          <p className="flex items-center gap-2 rounded-2xl border border-dashed p-5 text-muted-foreground">
            <Lock aria-hidden className="size-5 shrink-0" />
            {lockedText}
          </p>
        )}
      </section>
    </div>
  );
}
