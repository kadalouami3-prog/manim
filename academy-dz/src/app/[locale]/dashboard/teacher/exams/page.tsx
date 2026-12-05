import type { Metadata } from "next";
import { ClipboardCheck, Plus } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { STATUS_VARIANT } from "@/components/courses/status";
import { PageHeader } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Link } from "@/i18n/navigation";
import { requireArea } from "@/lib/auth/session";
import { getCurriculum } from "@/lib/data/public";
import { createClient } from "@/lib/supabase/server";
import { localized } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("assess.exams");
  return { title: t("title") };
}

export default async function TeacherExamsPage() {
  const viewer = await requireArea("teacher");
  const t = await getTranslations();
  const locale = await getLocale();
  const supabase = await createClient();
  const [{ data, error }, { data: pending }, curriculum] = await Promise.all([
    supabase
      .from("exams")
      .select("id, title, status, kind, level_id, subject_id, total_points, duration_minutes, updated_at, exam_questions(count)")
      .eq("author_id", viewer.id)
      .order("updated_at", { ascending: false })
      .limit(200),
    supabase.from("exam_attempts").select("exam_id").eq("needs_manual_grading", true).eq("status", "submitted").limit(1000),
    getCurriculum(),
  ]);
  const rows = data ?? [];
  const toGrade = new Map<string, number>();
  for (const p of pending ?? []) toGrade.set(p.exam_id, (toGrade.get(p.exam_id) ?? 0) + 1);
  const name = (list: { id: string }[] | undefined, id: string) => {
    const row = list?.find((x) => x.id === id);
    return row ? localized(row, "name", locale) : "";
  };

  return (
    <>
      <PageHeader
        title={t("assess.exams.title")}
        subtitle={t("assess.exams.subtitle")}
        actions={
          <Button asChild>
            <Link href="/dashboard/teacher/exams/new">
              <Plus aria-hidden />
              {t("assess.exams.new")}
            </Link>
          </Button>
        }
      />
      {error ? <Alert variant="danger">{t("errors.genericText")}</Alert> : null}
      {rows.length === 0 && !error ? (
        <EmptyState
          icon={ClipboardCheck}
          title={t("assess.exams.empty")}
          action={
            <Button asChild>
              <Link href="/dashboard/teacher/exams/new">{t("assess.exams.new")}</Link>
            </Button>
          }
        >
          {t("assess.exams.emptyText")}
        </EmptyState>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {rows.map((e) => {
            const count = (e.exam_questions as unknown as { count: number }[] | null)?.[0]?.count ?? 0;
            const grading = toGrade.get(e.id) ?? 0;
            return (
              <li key={e.id} className="flex flex-col gap-2 rounded-2xl border bg-card p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={STATUS_VARIANT[e.status as keyof typeof STATUS_VARIANT]}>{t(`courses.status.${e.status}`)}</Badge>
                  <Badge variant="outline">{t(`assess.kinds.${e.kind}`)}</Badge>
                  {grading > 0 ? <Badge variant="warning">{t("assess.exams.toGrade", { count: grading })}</Badge> : null}
                </div>
                <h2 className="font-semibold">
                  <Link href={`/dashboard/teacher/exams/${e.id}`} className="hover:text-primary">
                    {e.title}
                  </Link>
                </h2>
                <p className="text-xs text-muted-foreground">
                  {name(curriculum?.levels, e.level_id)} · {name(curriculum?.subjects, e.subject_id)} · {t("assess.exams.summary", { count, points: Number(e.total_points) })}
                  {e.duration_minutes ? ` · ${t("assess.exams.minutes", { count: e.duration_minutes })}` : ""}
                </p>
                <div className="mt-auto flex flex-wrap gap-2 pt-1">
                  <Button asChild size="sm" variant="outline">
                    <Link href={`/dashboard/teacher/exams/${e.id}`}>{t("assess.exams.edit")}</Link>
                  </Button>
                  <Button asChild size="sm" variant="ghost">
                    <Link href={`/dashboard/teacher/exams/${e.id}/results`}>{t("assess.exams.results")}</Link>
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
