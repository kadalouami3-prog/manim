import { Suspense } from "react";
import type { Metadata } from "next";
import { CheckCircle2, NotebookPen } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { PracticeFilters } from "@/components/assessments/practice-filters";
import { CourseGridSkeleton } from "@/components/courses/course-card";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Link } from "@/i18n/navigation";
import { getViewer } from "@/lib/auth/session";
import { getCurriculum } from "@/lib/data/public";
import { createClient } from "@/lib/supabase/server";
import { localized } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("practice.exercises");
  return { title: t("title"), description: t("subtitle") };
}

type SearchParams = Record<string, string | string[] | undefined>;

export default function ExercisesPage({ searchParams }: PageProps<"/[locale]/exercises">) {
  return (
    <div className="mx-auto max-w-[1240px] px-4 py-10 sm:px-6 sm:py-14">
      <Header />
      <Suspense fallback={<CourseGridSkeleton />}>
        <ExerciseList searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Header() {
  const t = await getTranslations("practice.exercises");
  return (
    <header className="mb-8 max-w-2xl">
      <h1 className="text-3xl font-bold sm:text-4xl">{t("title")}</h1>
      <p className="mt-2 text-muted-foreground sm:text-lg">{t("subtitle")}</p>
    </header>
  );
}

const COLUMNS = "id, title, difficulty, level_id, subject_id, chapter_id, access_type, course_id";

async function ExerciseList({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const [t, locale, sp, curriculum, viewer] = await Promise.all([getTranslations(), getLocale(), searchParams, getCurriculum(), getViewer()]);
  const q = typeof sp.q === "string" ? sp.q.slice(0, 100) : "";
  const level = curriculum?.levels.find((l) => l.code === sp.level);
  const subject = curriculum?.subjects.find((s) => s.code === sp.subject);
  const supabase = await createClient();
  let query = q.trim() ? supabase.rpc("search_exercises", { _q: q }).select(COLUMNS) : supabase.from("exercises").select(COLUMNS).order("published_at", { ascending: false });
  query = query.eq("status", "published");
  if (level) query = query.eq("level_id", level.id);
  if (subject) query = query.eq("subject_id", subject.id);
  const { data, error } = await query.limit(60);
  const rows = (data ?? []) as { id: string; title: string; difficulty: string; level_id: string; subject_id: string; chapter_id: string | null; access_type: string; course_id: string | null }[];
  const ids = rows.map((r) => r.id);
  const [{ data: progress }, { data: chapters }] = await Promise.all([
    viewer && ids.length
      ? supabase.from("exercise_progress").select("exercise_id, status").eq("student_id", viewer.id).in("exercise_id", ids)
      : Promise.resolve({ data: [] as { exercise_id: string; status: string }[] }),
    ids.length
      ? supabase.from("chapters").select("id, title_ar, title_fr, title_en").in("id", [...new Set(rows.map((r) => r.chapter_id).filter((c): c is string => Boolean(c)))])
      : Promise.resolve({ data: [] as { id: string }[] }),
  ]);
  const status = new Map((progress ?? []).map((p) => [p.exercise_id, p.status]));
  const name = (list: { id: string }[] | undefined, id: string | null, field = "name") => {
    const row = list?.find((x) => x.id === id);
    return row ? localized(row, field, locale) : "";
  };

  return (
    <>
      <PracticeFilters curriculum={curriculum} q={q} level={level?.code} subject={subject?.code} searchLabel={t("practice.exercises.search")} />
      {error ? (
        <Alert variant="danger">{t("catalog.unavailable")}</Alert>
      ) : rows.length === 0 ? (
        <EmptyState className="bg-card" icon={NotebookPen} title={t("practice.exercises.empty")}>
          {t("practice.exercises.emptyHint")}
        </EmptyState>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((x) => (
            <li key={x.id}>
              <Link href={`/exercises/${x.id}`} className="flex h-full flex-col gap-2 rounded-2xl border bg-card p-4 transition-colors hover:border-ink-300">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">{t(`assess.difficulty.${x.difficulty}`)}</Badge>
                  {x.access_type === "premium" ? <Badge variant="warning">{t("practice.premium")}</Badge> : null}
                  {status.get(x.id) === "solved" ? (
                    <Badge variant="success">
                      <CheckCircle2 aria-hidden className="size-3" />
                      {t("practice.exercise.solvedLabel")}
                    </Badge>
                  ) : null}
                </div>
                <h2 className="font-semibold">{x.title}</h2>
                <p className="mt-auto text-xs text-muted-foreground">
                  {name(curriculum?.levels, x.level_id)} · {name(curriculum?.subjects, x.subject_id)}
                  {x.chapter_id ? ` · ${name(chapters as { id: string }[], x.chapter_id, "title")}` : ""}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
