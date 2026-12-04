import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { ChapterEditor, type ChapterItem } from "@/components/dashboard/chapter-editor";
import { PageHeader } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/input";
import { requireArea } from "@/lib/auth/session";
import { getCurriculum } from "@/lib/data/public";
import { createClient } from "@/lib/supabase/server";
import { localized } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("curriculum");
  return { title: t("title") };
}

export default async function CurriculumPage({ searchParams }: PageProps<"/[locale]/dashboard/content/curriculum">) {
  await requireArea("content");
  const t = await getTranslations();
  const locale = await getLocale();
  const sp = await searchParams;
  const curriculum = await getCurriculum();

  if (!curriculum || curriculum.levels.length === 0 || curriculum.subjects.length === 0) {
    return (
      <>
        <PageHeader title={t("curriculum.title")} subtitle={t("curriculum.subtitle")} />
        <Alert variant="danger">{t("errors.genericText")}</Alert>
      </>
    );
  }

  const level = curriculum.levels.find((l) => l.code === sp.level) ?? curriculum.levels[0];
  const subject = curriculum.subjects.find((s) => s.code === sp.subject) ?? curriculum.subjects[0];
  const taught = curriculum.levelSubjects.some((ls) => ls.level_id === level.id && ls.subject_id === subject.id);
  const streamIds = new Set(curriculum.levelStreams.filter((ls) => ls.level_id === level.id).map((ls) => ls.stream_id));
  const streams = curriculum.streams.filter((s) => streamIds.has(s.id));

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("chapters")
    .select("id, title_ar, title_fr, title_en, description, is_published, chapter_streams(stream_id)")
    .eq("level_id", level.id)
    .eq("subject_id", subject.id)
    .order("sort_order")
    .order("created_at");
  const chapters: ChapterItem[] = (data ?? []).map((row) => ({
    id: row.id,
    title_ar: row.title_ar,
    title_fr: row.title_fr,
    title_en: row.title_en,
    description: row.description,
    is_published: row.is_published,
    streamIds: ((row.chapter_streams ?? []) as { stream_id: string }[]).map((cs) => cs.stream_id),
  }));

  return (
    <>
      <PageHeader title={t("curriculum.title")} subtitle={t("curriculum.subtitle")} />
      <form method="get" className="mb-5 grid gap-2 rounded-2xl border bg-card p-3 sm:grid-cols-[1fr_1fr_auto]">
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {t("curriculum.level")}
          <NativeSelect name="level" defaultValue={level.code}>
            {(["middle", "secondary"] as const).map((cycle) => (
              <optgroup key={cycle} label={t(`cycles.${cycle}`)}>
                {curriculum.levels
                  .filter((l) => l.cycle === cycle)
                  .map((l) => (
                    <option key={l.id} value={l.code}>
                      {localized(l, "name", locale)}
                    </option>
                  ))}
              </optgroup>
            ))}
          </NativeSelect>
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold">
          {t("curriculum.subject")}
          <NativeSelect name="subject" defaultValue={subject.code}>
            {curriculum.subjects.map((s) => (
              <option key={s.id} value={s.code}>
                {localized(s, "name", locale)}
              </option>
            ))}
          </NativeSelect>
        </label>
        <Button type="submit" size="lg" className="self-end">
          {t("curriculum.show")}
        </Button>
      </form>

      {!taught ? <Alert className="mb-4">{t("curriculum.notTaught")}</Alert> : null}
      {error ? (
        <Alert variant="danger">{t("errors.genericText")}</Alert>
      ) : (
        <ChapterEditor key={`${level.id}:${subject.id}`} levelId={level.id} subjectId={subject.id} chapters={chapters} streams={streams} />
      )}
    </>
  );
}
