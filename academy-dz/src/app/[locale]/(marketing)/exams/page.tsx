import { Suspense } from "react";
import type { Metadata } from "next";
import { CalendarClock, ClipboardCheck, Clock } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { PracticeFilters } from "@/components/assessments/practice-filters";
import { CourseGridSkeleton } from "@/components/courses/course-card";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { Link } from "@/i18n/navigation";
import { getCurriculum } from "@/lib/data/public";
import { createClient } from "@/lib/supabase/server";
import { formatDate, localized } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("practice.exams");
  return { title: t("title"), description: t("subtitle") };
}

type SearchParams = Record<string, string | string[] | undefined>;

export default function ExamsPage({ searchParams }: PageProps<"/[locale]/exams">) {
  return (
    <div className="mx-auto max-w-[1240px] px-4 py-10 sm:px-6 sm:py-14">
      <Header />
      <Suspense fallback={<CourseGridSkeleton />}>
        <ExamList searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function Header() {
  const t = await getTranslations("practice.exams");
  return (
    <header className="mb-8 max-w-2xl">
      <h1 className="text-3xl font-bold sm:text-4xl">{t("title")}</h1>
      <p className="mt-2 text-muted-foreground sm:text-lg">{t("subtitle")}</p>
    </header>
  );
}

async function ExamList({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const [t, locale, sp, curriculum] = await Promise.all([getTranslations(), getLocale(), searchParams, getCurriculum()]);
  const level = curriculum?.levels.find((l) => l.code === sp.level);
  const subject = curriculum?.subjects.find((s) => s.code === sp.subject);
  const supabase = await createClient();
  let query = supabase
    .from("exams")
    .select("id, title, kind, level_id, subject_id, duration_minutes, total_points, opens_at, closes_at, access_type")
    .eq("status", "published")
    .order("published_at", { ascending: false })
    .limit(60);
  if (level) query = query.eq("level_id", level.id);
  if (subject) query = query.eq("subject_id", subject.id);
  const { data, error } = await query;
  const rows = data ?? [];
  const name = (list: { id: string }[] | undefined, id: string) => {
    const row = list?.find((x) => x.id === id);
    return row ? localized(row, "name", locale) : "";
  };

  return (
    <>
      <PracticeFilters curriculum={curriculum} level={level?.code} subject={subject?.code} searchLabel="" withSearch={false} />
      {error ? (
        <Alert variant="danger">{t("catalog.unavailable")}</Alert>
      ) : rows.length === 0 ? (
        <EmptyState className="bg-card" icon={ClipboardCheck} title={t("practice.exams.empty")}>
          {t("practice.exams.emptyHint")}
        </EmptyState>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {rows.map((e) => (
            <li key={e.id}>
              <Link href={`/exams/${e.id}`} className="flex h-full flex-col gap-2 rounded-2xl border bg-card p-4 transition-colors hover:border-ink-300">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">{t(`assess.kinds.${e.kind}`)}</Badge>
                  {e.access_type === "premium" ? <Badge variant="warning">{t("practice.premium")}</Badge> : null}
                </div>
                <h2 className="font-semibold">{e.title}</h2>
                <p className="text-xs text-muted-foreground">
                  {name(curriculum?.levels, e.level_id)} · {name(curriculum?.subjects, e.subject_id)}
                </p>
                <p className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                  {e.duration_minutes ? (
                    <span className="flex items-center gap-1">
                      <Clock aria-hidden className="size-4" />
                      {t("assess.exams.minutes", { count: e.duration_minutes })}
                    </span>
                  ) : null}
                  <span>{t("practice.exam.pointsTotal", { count: Number(e.total_points) })}</span>
                  {e.closes_at ? (
                    <span className="flex items-center gap-1">
                      <CalendarClock aria-hidden className="size-4" />
                      {t("practice.exam.until", { date: formatDate(locale, e.closes_at, { timeStyle: "short" }) })}
                    </span>
                  ) : null}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
