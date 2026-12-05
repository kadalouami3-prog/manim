import { Suspense } from "react";
import type { Metadata } from "next";
import { CalendarClock, Clock, Eye, ListChecks, Repeat, Trophy } from "lucide-react";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { StartExamButton } from "@/components/assessments/start-exam-button";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { getViewer } from "@/lib/auth/session";
import { requestTime } from "@/lib/data/assessments";
import { getCurriculum } from "@/lib/data/public";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatNumber, localized } from "@/lib/utils";

const UUID = /^[0-9a-f-]{36}$/i;

export const metadata: Metadata = { robots: { index: false, follow: true } };

interface MyAttempt {
  attempt_id: string;
  attempt_number: number;
  status: "in_progress" | "submitted" | "graded";
  started_at: string;
  submitted_at: string | null;
  score: number | null;
  max_score: number | null;
  released: boolean;
}

export default function ExamPage({ params }: PageProps<"/[locale]/exams/[examId]">) {
  return (
    <Suspense fallback={<div className="mx-auto h-[60vh] max-w-3xl animate-pulse px-4 py-10" aria-busy />}>
      <ExamView params={params} />
    </Suspense>
  );
}

async function ExamView({ params }: { params: Promise<{ examId: string }> }) {
  const { examId } = await params;
  if (!UUID.test(examId)) notFound();
  const [t, locale, viewer, curriculum] = await Promise.all([getTranslations(), getLocale(), getViewer(), getCurriculum()]);
  const supabase = await createClient();
  const [{ data: exam }, { data: mine }] = await Promise.all([
    supabase
      .from("exams")
      .select("id, title, description, kind, level_id, subject_id, course_id, status, duration_minutes, max_attempts, opens_at, closes_at, review_mode, passing_score, total_points, courses(title)")
      .eq("id", examId)
      .maybeSingle(),
    viewer ? supabase.rpc("get_my_attempts", { _exam_id: examId }) : Promise.resolve({ data: [] as MyAttempt[] }),
  ]);
  if (!exam) notFound();
  const attempts = (mine ?? []) as MyAttempt[];
  const open = attempts.find((a) => a.status === "in_progress");
  const now = requestTime();
  const notYet = exam.opens_at ? new Date(exam.opens_at).getTime() > now : false;
  const closed = exam.closes_at ? new Date(exam.closes_at).getTime() <= now : false;
  const used = attempts.length;
  const noneLeft = exam.max_attempts !== null && used >= exam.max_attempts && !open;
  const level = curriculum?.levels.find((l) => l.id === exam.level_id);
  const subject = curriculum?.subjects.find((s) => s.id === exam.subject_id);
  const course = exam.courses as unknown as { title: string } | null;
  const n = (v: number) => formatNumber(locale, Math.round(v * 100) / 100);

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 sm:py-12">
      {exam.status !== "published" ? <Alert className="mb-4">{t("practice.exam.draft")}</Alert> : null}
      <nav className="mb-3 text-sm text-muted-foreground">
        <Link href="/exams" className="hover:text-primary">
          {t("practice.exams.title")}
        </Link>
        {course && exam.course_id ? (
          <>
            {" · "}
            <Link href={`/courses/${exam.course_id}`} className="hover:text-primary">
              {course.title}
            </Link>
          </>
        ) : null}
      </nav>
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline">{t(`assess.kinds.${exam.kind}`)}</Badge>
        <span className="text-sm text-muted-foreground">
          {level ? localized(level, "name", locale) : ""} · {subject ? localized(subject, "name", locale) : ""}
        </span>
      </div>
      <h1 className="mt-2 text-2xl font-bold sm:text-3xl">{exam.title}</h1>
      {exam.description ? <p className="mt-3 whitespace-pre-line text-muted-foreground">{exam.description}</p> : null}

      <dl className="mt-6 grid gap-3 rounded-2xl border bg-card p-4 text-sm sm:grid-cols-2">
        <Info icon={<ListChecks aria-hidden />} label={t("practice.exam.points")} value={t("practice.exam.pointsTotal", { count: Number(exam.total_points) })} />
        <Info icon={<Clock aria-hidden />} label={t("practice.exam.duration")} value={exam.duration_minutes ? t("assess.exams.minutes", { count: exam.duration_minutes }) : t("practice.exam.noLimit")} />
        <Info
          icon={<Repeat aria-hidden />}
          label={t("practice.exam.attempts")}
          value={exam.max_attempts ? t("practice.exam.attemptsUsed", { used, max: exam.max_attempts }) : t("practice.exam.unlimited")}
        />
        <Info icon={<Eye aria-hidden />} label={t("practice.exam.review")} value={t(`practice.exam.reviewModes.${exam.review_mode}`)} />
        {exam.opens_at ? <Info icon={<CalendarClock aria-hidden />} label={t("practice.exam.opens")} value={formatDate(locale, exam.opens_at, { timeStyle: "short" })} /> : null}
        {exam.closes_at ? <Info icon={<CalendarClock aria-hidden />} label={t("practice.exam.closes")} value={formatDate(locale, exam.closes_at, { timeStyle: "short" })} /> : null}
        {exam.passing_score !== null ? <Info icon={<Trophy aria-hidden />} label={t("practice.exam.passing")} value={`${n(Number(exam.passing_score))}%`} /> : null}
      </dl>

      <div className="mt-6 flex flex-col items-start gap-3">
        {!viewer ? (
          <Button asChild size="lg">
            <Link href={`/login?next=${encodeURIComponent(`/exams/${examId}`)}`}>{t("practice.exam.loginToStart")}</Link>
          </Button>
        ) : open ? (
          <StartExamButton examId={examId} resume />
        ) : notYet ? (
          <Alert>{t("practice.exam.errors.exam_not_open")}</Alert>
        ) : closed ? (
          <Alert>{t("practice.exam.errors.exam_closed")}</Alert>
        ) : noneLeft ? (
          <Alert>{t("practice.exam.errors.no_attempts_left")}</Alert>
        ) : (
          <>
            {exam.duration_minutes ? <p className="text-sm text-muted-foreground">{t("practice.exam.timerNote", { count: exam.duration_minutes })}</p> : null}
            <StartExamButton examId={examId} resume={false} />
          </>
        )}
      </div>

      {attempts.length ? (
        <section className="mt-10" aria-labelledby="my-attempts">
          <h2 id="my-attempts" className="mb-3 text-lg font-semibold">
            {t("practice.exam.myAttempts")}
          </h2>
          <ul className="flex flex-col gap-2">
            {attempts.map((a) => (
              <li key={a.attempt_id} className="flex flex-wrap items-center gap-3 rounded-xl border bg-card px-4 py-3">
                <span className="font-medium">{t("practice.exam.attemptN", { n: a.attempt_number })}</span>
                <span className="text-sm text-muted-foreground">{formatDate(locale, a.submitted_at ?? a.started_at, { timeStyle: "short" })}</span>
                <span className="ms-auto text-sm font-semibold tabular-nums" dir="ltr">
                  {a.status === "in_progress"
                    ? t("practice.exam.inProgress")
                    : a.released && a.score !== null
                      ? `${n(Number(a.score))} / ${n(Number(a.max_score))}`
                      : t("practice.exam.awaiting")}
                </span>
                {a.status !== "in_progress" ? (
                  <Button asChild size="sm" variant="ghost">
                    <Link href={`/exams/${examId}/attempts/${a.attempt_id}`}>{t("practice.exam.viewResult")}</Link>
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function Info({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-start gap-2">
      <span className="mt-0.5 text-muted-foreground [&_svg]:size-4">{icon}</span>
      <div>
        <dt className="text-xs text-muted-foreground">{label}</dt>
        <dd className="font-medium">{value}</dd>
      </div>
    </div>
  );
}
