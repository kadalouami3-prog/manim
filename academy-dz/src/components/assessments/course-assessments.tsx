import { BarChart3, ClipboardList, PencilLine, Plus } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { createClient } from "@/lib/supabase/server";

/** Teacher view: the exercises and exams of a course, with shortcuts to create more. */
export async function CourseAssessments({ courseId }: { courseId: string }) {
  const t = await getTranslations();
  const supabase = await createClient();
  const [{ data: exercises }, { data: exams }] = await Promise.all([
    supabase.from("exercises").select("id, title, status, difficulty").eq("course_id", courseId).order("sort_order").order("created_at"),
    supabase.from("exams").select("id, title, status, kind, total_points").eq("course_id", courseId).order("created_at"),
  ]);
  const base = `/dashboard/teacher/courses/${courseId}`;
  const statusBadge = (status: string) =>
    status === "published" ? null : <Badge variant="warning">{t(`courses.status.${status}`)}</Badge>;

  return (
    <div className="grid gap-5 md:grid-cols-2">
      <section aria-labelledby="ex-title" className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <h3 id="ex-title" className="font-semibold">
            {t("exercises.heading")}
          </h3>
          <Button asChild variant="outline" size="sm">
            <Link href={`${base}/exercises/new`}>
              <Plus aria-hidden />
              {t("exercises.new")}
            </Link>
          </Button>
        </div>
        {exercises?.length ? (
          <ul className="divide-y rounded-xl border">
            {exercises.map((x) => (
              <li key={x.id}>
                <Link href={`${base}/exercises/${x.id}`} className="flex items-center gap-2 px-3 py-2.5 hover:bg-surface">
                  <PencilLine aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate">{x.title}</span>
                  <Badge variant="outline">{t(`assess.difficulty.${x.difficulty}`)}</Badge>
                  {statusBadge(x.status)}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">{t("exercises.none")}</p>
        )}
      </section>
      <section aria-labelledby="exam-title" className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <h3 id="exam-title" className="font-semibold">
            {t("exams.heading")}
          </h3>
          <Button asChild variant="outline" size="sm">
            <Link href={`${base}/exams/new`}>
              <Plus aria-hidden />
              {t("exams.new")}
            </Link>
          </Button>
        </div>
        {exams?.length ? (
          <ul className="divide-y rounded-xl border">
            {exams.map((e) => (
              <li key={e.id} className="flex items-center gap-1 pe-1">
                <Link href={`${base}/exams/${e.id}`} className="flex min-w-0 flex-1 items-center gap-2 px-3 py-2.5 hover:bg-surface">
                  <ClipboardList aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate">{e.title}</span>
                  <Badge variant="outline">{t(`assess.kinds.${e.kind}`)}</Badge>
                  {statusBadge(e.status)}
                </Link>
                <Button asChild variant="ghost" size="icon" aria-label={t("exams.form.results")}>
                  <Link href={`${base}/exams/${e.id}/results`}>
                    <BarChart3 aria-hidden />
                  </Link>
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">{t("exams.none")}</p>
        )}
      </section>
    </div>
  );
}
