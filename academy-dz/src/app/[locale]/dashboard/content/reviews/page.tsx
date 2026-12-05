import type { Metadata } from "next";
import { Eye, SearchCheck } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { ReviewControls } from "@/components/courses/review-controls";
import { PageHeader } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Link } from "@/i18n/navigation";
import { requireArea } from "@/lib/auth/session";
import { getCurriculum } from "@/lib/data/public";
import { createClient } from "@/lib/supabase/server";
import { formatDate, localized } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("reviews");
  return { title: t("title") };
}

export default async function ReviewsPage() {
  await requireArea("content");
  const t = await getTranslations();
  const locale = await getLocale();
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("review_requests")
    .select("id, message, created_at, submitted_by, course:courses!inner(id, title, subtitle, level_id, subject_id, status, lessons(count))")
    .eq("status", "pending")
    .not("course_id", "is", null)
    .order("created_at");
  const requests = (data ?? []) as unknown as {
    id: string;
    message: string | null;
    created_at: string;
    submitted_by: string;
    course: { id: string; title: string; subtitle: string | null; level_id: string; subject_id: string; status: string; lessons: { count: number }[] };
  }[];
  const [curriculum, { data: people }] = await Promise.all([
    getCurriculum(),
    requests.length
      ? supabase.from("profiles").select("id, full_name").in("id", [...new Set(requests.map((r) => r.submitted_by))])
      : Promise.resolve({ data: [] as { id: string; full_name: string }[] }),
  ]);
  const names = new Map((people ?? []).map((p) => [p.id, p.full_name]));

  return (
    <>
      <PageHeader title={t("reviews.title")} subtitle={t("reviews.subtitle")} />
      {error ? <Alert variant="danger">{t("errors.genericText")}</Alert> : null}
      {requests.length === 0 && !error ? (
        <EmptyState className="bg-card" icon={SearchCheck} title={t("reviews.empty")} />
      ) : (
        <ul className="flex flex-col gap-4">
          {requests.map((r) => {
            const level = curriculum?.levels.find((l) => l.id === r.course.level_id);
            const subject = curriculum?.subjects.find((s) => s.id === r.course.subject_id);
            return (
              <li key={r.id} className="grid gap-4 rounded-2xl border bg-card p-4 md:grid-cols-[minmax(0,1fr)_20rem]">
                <div className="flex min-w-0 flex-col gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {level ? <Badge variant="outline">{localized(level, "name", locale)}</Badge> : null}
                    {subject ? <Badge variant="outline">{localized(subject, "name", locale)}</Badge> : null}
                    <Badge variant="outline">{t("courses.lessonsCount", { count: r.course.lessons?.[0]?.count ?? 0 })}</Badge>
                  </div>
                  <h2 className="text-lg font-semibold">{r.course.title}</h2>
                  {r.course.subtitle ? <p className="text-sm text-muted-foreground">{r.course.subtitle}</p> : null}
                  <p className="text-sm text-muted-foreground">
                    {t("reviews.submittedBy", { name: names.get(r.submitted_by) || "—" })} {t("reviews.submittedAt", { date: formatDate(locale, r.created_at) })}
                  </p>
                  {r.message ? (
                    <blockquote className="rounded-xl border-s-4 border-accent bg-surface px-3 py-2 text-sm">
                      <span className="font-semibold">{t("reviews.message")}: </span>
                      <span className="whitespace-pre-line">{r.message}</span>
                    </blockquote>
                  ) : null}
                  <Button asChild variant="outline" className="mt-auto self-start">
                    <Link href={`/courses/${r.course.id}`}>
                      <Eye aria-hidden />
                      {t("reviews.preview")}
                    </Link>
                  </Button>
                </div>
                <ReviewControls courseId={r.course.id} />
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
