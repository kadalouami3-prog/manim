import { Suspense } from "react";
import type { Metadata } from "next";
import { CalendarClock, ListChecks, RotateCcw, Timer, Trophy } from "lucide-react";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { StartExamButton } from "@/components/assessments/student-buttons";
import { BackLink } from "@/components/assessments/back-link";
import { RichText } from "@/components/content/rich-text";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { getViewer } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatNumber } from "@/lib/utils";

const UUID = /^[0-9a-f-]{36}$/i;

/** Whether the exam has not opened yet or is already closed (the database re-checks when starting). */
function examWindow(opensAt: string | null, closesAt: string | null) {
  const now = Date.now();
  return {
    notYet: Boolean(opensAt && new Date(opensAt).getTime() > now),
    closed: Boolean(closesAt && new Date(closesAt).getTime() <= now),
  };
}

export const metadata: Metadata = { robots: { index: false, follow: true } };

export default function ExamIntroPage({ params }: PageProps<"/[locale]/courses/[courseId]/exams/[examId]">) {
  return (
    <Suspense fallback={<div className="mx-auto h-96 max-w-3xl animate-pulse px-4 py-10" aria-busy />}>
      <ExamIntro params={params} />
    </Suspense>
  );
}

async function ExamIntro({ params }: { params: Promise<{ courseId: string; examId: string }> }) {
  const { courseId, examId } = await params;
  if (!UUID.test(courseId) || !UUID.test(examId)) notFound();
  const viewer = await getViewer();
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  const supabase = await createClient();
  const [{ data: exam }, { data: course }] = await Promise.all([
    supabase
      .from("exams")
      .select("id, title, description, kind, status, duration_minutes, opens_at, closes_at, max_attempts, review_mode, passing_score, total_points, course_id")
      .eq("id", examId)
      .eq("course_id", courseId)
      .maybeSingle(),
    supabase.from("courses").select("id, title").eq("id", courseId).maybeSingle(),
  ]);
  if (!exam || !course) notFound();

  const [{ data: canTake }, { data: attempts }] = viewer
    ? await Promise.all([
        supabase.rpc("can_take_exam", { _exam_id: examId }),
        supabase
          .from("exam_attempts")
          .select("id, attempt_number, status, submitted_at, score, max_score, needs_manual_grading")
          .eq("exam_id", examId)
          .eq("student_id", viewer.id)
          .order("attempt_number", { ascending: false }),
      ])
    : [{ data: false }, { data: [] as never[] }];

  const { notYet, closed } = examWindow(exam.opens_at, exam.closes_at);
  const open = attempts?.find((a) => a.status === "in_progress");
  const used = attempts?.length ?? 0;
  const left = exam.max_attempts === null ? null : Math.max(0, exam.max_attempts - used);
  const dt = (iso: string) => formatDate(locale, iso, { dateStyle: "medium", timeStyle: "short" });

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
      <BackLink href={`/courses/${courseId}`}>{course.title}</BackLink>
      {exam.status !== "published" ? <Alert className="mb-5">{t("course.previewNotice")}</Alert> : null}
      <div className="mb-2 flex flex-wrap gap-1.5">
        <Badge>{t(`assess.kinds.${exam.kind}`)}</Badge>
      </div>
      <h1 className="text-3xl font-bold">{exam.title}</h1>
      {exam.description ? (
        <div className="mt-4">
          <RichText source={exam.description} />
        </div>
      ) : null}

      <dl className="mt-6 grid gap-3 rounded-2xl border bg-card p-4 sm:grid-cols-2">
        <div className="flex items-center gap-3">
          <Timer aria-hidden className="size-5 text-muted-foreground" />
          <div>
            <dt className="text-sm text-muted-foreground">{t("examIntro.duration")}</dt>
            <dd className="font-semibold">{exam.duration_minutes ? t("examIntro.minutes", { count: exam.duration_minutes }) : t("examIntro.noLimit")}</dd>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <ListChecks aria-hidden className="size-5 text-muted-foreground" />
          <div>
            <dt className="text-sm text-muted-foreground">{t("examIntro.total")}</dt>
            <dd className="font-semibold">{t("assess.points", { points: formatNumber(locale, Number(exam.total_points)) })}</dd>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <RotateCcw aria-hidden className="size-5 text-muted-foreground" />
          <div>
            <dt className="text-sm text-muted-foreground">{t("examIntro.attempts")}</dt>
            <dd className="font-semibold">
              {exam.max_attempts === null ? t("examIntro.unlimited") : t("examIntro.attemptsUsed", { used, max: exam.max_attempts })}
            </dd>
          </div>
        </div>
        {exam.passing_score !== null ? (
          <div className="flex items-center gap-3">
            <Trophy aria-hidden className="size-5 text-muted-foreground" />
            <div>
              <dt className="text-sm text-muted-foreground">{t("examIntro.passing")}</dt>
              <dd className="font-semibold">{formatNumber(locale, Number(exam.passing_score))}%</dd>
            </div>
          </div>
        ) : null}
        {exam.opens_at || exam.closes_at ? (
          <div className="flex items-center gap-3 sm:col-span-2">
            <CalendarClock aria-hidden className="size-5 text-muted-foreground" />
            <div>
              <dt className="text-sm text-muted-foreground">{t("examIntro.window")}</dt>
              <dd className="font-semibold">
                {exam.opens_at ? t("examIntro.opens", { date: dt(exam.opens_at) }) : null}
                {exam.opens_at && exam.closes_at ? " · " : null}
                {exam.closes_at ? t("examIntro.closes", { date: dt(exam.closes_at) }) : null}
              </dd>
            </div>
          </div>
        ) : null}
      </dl>
      <p className="mt-3 text-sm text-muted-foreground">{t(`examIntro.reviewRules.${exam.review_mode}`)}</p>

      <div className="mt-6 flex flex-col gap-3">
        {!viewer ? (
          <Button asChild size="lg">
            <Link href={`/login?next=${encodeURIComponent(`/courses/${courseId}/exams/${examId}`)}`}>{t("examIntro.loginToStart")}</Link>
          </Button>
        ) : open ? (
          <StartExamButton examId={examId} resume />
        ) : !canTake ? (
          <Alert>{t("examIntro.locked")}</Alert>
        ) : notYet ? (
          <Alert>{t("examIntro.notOpen")}</Alert>
        ) : closed ? (
          <Alert>{t("examIntro.closed")}</Alert>
        ) : left === 0 ? (
          <Alert>{t("examIntro.noAttemptsLeft")}</Alert>
        ) : (
          <>
            {exam.duration_minutes ? <p className="text-sm text-muted-foreground">{t("examIntro.timerWarning", { count: exam.duration_minutes })}</p> : null}
            <StartExamButton examId={examId} resume={false} />
          </>
        )}
      </div>

      {attempts && attempts.filter((a) => a.status !== "in_progress").length > 0 ? (
        <section className="mt-8" aria-labelledby="previous">
          <h2 id="previous" className="mb-3 text-lg font-bold">
            {t("examIntro.previous")}
          </h2>
          <ul className="divide-y rounded-2xl border bg-card">
            {attempts
              .filter((a) => a.status !== "in_progress")
              .map((a) => (
                <li key={a.id}>
                  <Link href={`/dashboard/student/attempts/${a.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-surface">
                    <span className="flex-1">
                      {t("results.attempt")} {formatNumber(locale, a.attempt_number)}
                      {a.submitted_at ? <span className="text-sm text-muted-foreground"> · {dt(a.submitted_at)}</span> : null}
                    </span>
                    <span className="font-semibold text-primary">{t("examIntro.viewResult")}</span>
                  </Link>
                </li>
              ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
