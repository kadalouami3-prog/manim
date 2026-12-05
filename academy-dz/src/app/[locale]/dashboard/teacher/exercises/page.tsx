import type { Metadata } from "next";
import { NotebookPen, Plus } from "lucide-react";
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
import { formatDate, localized } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("assess.exercises");
  return { title: t("title") };
}

export default async function TeacherExercisesPage() {
  const viewer = await requireArea("teacher");
  const t = await getTranslations();
  const locale = await getLocale();
  const supabase = await createClient();
  const [{ data, error }, curriculum] = await Promise.all([
    supabase
      .from("exercises")
      .select("id, title, status, level_id, subject_id, difficulty, updated_at")
      .eq("author_id", viewer.id)
      .order("updated_at", { ascending: false })
      .limit(200),
    getCurriculum(),
  ]);
  const rows = data ?? [];
  const name = (list: { id: string }[] | undefined, id: string) => {
    const row = list?.find((x) => x.id === id);
    return row ? localized(row, "name", locale) : "";
  };

  return (
    <>
      <PageHeader
        title={t("assess.exercises.title")}
        subtitle={t("assess.exercises.subtitle")}
        actions={
          <Button asChild>
            <Link href="/dashboard/teacher/exercises/new">
              <Plus aria-hidden />
              {t("assess.exercises.new")}
            </Link>
          </Button>
        }
      />
      {error ? <Alert variant="danger">{t("errors.genericText")}</Alert> : null}
      {rows.length === 0 && !error ? (
        <EmptyState
          icon={NotebookPen}
          title={t("assess.exercises.empty")}
          action={
            <Button asChild>
              <Link href="/dashboard/teacher/exercises/new">{t("assess.exercises.new")}</Link>
            </Button>
          }
        >
          {t("assess.exercises.emptyText")}
        </EmptyState>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {rows.map((x) => (
            <li key={x.id}>
              <Link href={`/dashboard/teacher/exercises/${x.id}`} className="flex h-full flex-col gap-2 rounded-2xl border bg-card p-4 transition-colors hover:border-ink-300">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={STATUS_VARIANT[x.status as keyof typeof STATUS_VARIANT]}>{t(`courses.status.${x.status}`)}</Badge>
                  <Badge variant="outline">{t(`assess.difficulty.${x.difficulty}`)}</Badge>
                </div>
                <h2 className="font-semibold">{x.title}</h2>
                <p className="mt-auto text-xs text-muted-foreground">
                  {name(curriculum?.levels, x.level_id)} · {name(curriculum?.subjects, x.subject_id)} · {formatDate(locale, x.updated_at)}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
