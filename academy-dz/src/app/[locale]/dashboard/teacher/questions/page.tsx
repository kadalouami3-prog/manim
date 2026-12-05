import type { Metadata } from "next";
import { FileQuestion, Plus, Share2 } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { NativeSelect } from "@/components/ui/input";
import { QUESTION_TYPES } from "@/features/assessments/schemas";
import { Link } from "@/i18n/navigation";
import { requireArea } from "@/lib/auth/session";
import { promptExcerpt } from "@/lib/data/assessments";
import { getCurriculum } from "@/lib/data/public";
import { createClient } from "@/lib/supabase/server";
import { formatNumber, localized } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("questions");
  return { title: t("title") };
}

const UUID = /^[0-9a-f-]{36}$/i;

export default async function QuestionBankPage({ searchParams }: PageProps<"/[locale]/dashboard/teacher/questions">) {
  const viewer = await requireArea("teacher");
  const sp = await searchParams;
  const subject = typeof sp.subject === "string" && UUID.test(sp.subject) ? sp.subject : "";
  const level = typeof sp.level === "string" && UUID.test(sp.level) ? sp.level : "";
  const type = typeof sp.type === "string" && (QUESTION_TYPES as readonly string[]).includes(sp.type) ? sp.type : "";
  const scope = sp.scope === "shared" ? "shared" : "mine";
  const t = await getTranslations();
  const locale = await getLocale();
  const supabase = await createClient();

  let query = supabase
    .from("questions")
    .select("id, type, prompt, default_points, difficulty, is_shared, level_id, subject_id, author_id, updated_at")
    .order("updated_at", { ascending: false })
    .limit(200);
  query = scope === "mine" ? query.eq("author_id", viewer.id) : query.eq("is_shared", true).neq("author_id", viewer.id);
  if (subject) query = query.eq("subject_id", subject);
  if (level) query = query.eq("level_id", level);
  if (type) query = query.eq("type", type);
  const [{ data, error }, curriculum] = await Promise.all([query, getCurriculum()]);
  const questions = data ?? [];
  const name = (rows: object[] | undefined, id: string | null) => {
    const row = rows?.find((r) => (r as { id: string }).id === id);
    return row ? localized(row, "name", locale) : "";
  };

  return (
    <>
      <PageHeader
        title={t("questions.title")}
        subtitle={t("questions.subtitle")}
        actions={
          <Button asChild>
            <Link href="/dashboard/teacher/questions/new">
              <Plus aria-hidden />
              {t("questions.new")}
            </Link>
          </Button>
        }
      />

      <form className="mb-5 grid gap-3 rounded-2xl border bg-card p-3 sm:grid-cols-2 lg:grid-cols-5" role="search">
        <NativeSelect name="scope" defaultValue={scope} aria-label={t("questions.scope")}>
          <option value="mine">{t("questions.scopeMine")}</option>
          <option value="shared">{t("questions.scopeShared")}</option>
        </NativeSelect>
        <NativeSelect name="level" defaultValue={level} aria-label={t("questions.form.level")}>
          <option value="">{t("questions.allLevels")}</option>
          {curriculum?.levels.map((l) => (
            <option key={l.id} value={l.id}>
              {localized(l, "name", locale)}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect name="subject" defaultValue={subject} aria-label={t("questions.form.subject")}>
          <option value="">{t("questions.allSubjects")}</option>
          {curriculum?.subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {localized(s, "name", locale)}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect name="type" defaultValue={type} aria-label={t("questions.form.type")}>
          <option value="">{t("questions.allTypes")}</option>
          {QUESTION_TYPES.map((qt) => (
            <option key={qt} value={qt}>
              {t(`assess.types.${qt}`)}
            </option>
          ))}
        </NativeSelect>
        <Button type="submit" variant="secondary" className="h-12">
          {t("questions.filter")}
        </Button>
      </form>

      {error ? <Alert variant="danger">{t("errors.genericText")}</Alert> : null}
      {!error && questions.length === 0 ? (
        <EmptyState className="bg-card" icon={FileQuestion} title={t("questions.empty")}>
          {t("questions.emptyText")}
        </EmptyState>
      ) : (
        <ul className="flex flex-col gap-2">
          {questions.map((q) => {
            const own = q.author_id === viewer.id;
            const body = (
              <>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge>{t(`assess.types.${q.type}`)}</Badge>
                  <Badge variant="outline">{name(curriculum?.levels, q.level_id)}</Badge>
                  <Badge variant="outline">{name(curriculum?.subjects, q.subject_id)}</Badge>
                  <Badge variant="outline">{t(`assess.difficulty.${q.difficulty}`)}</Badge>
                  {q.is_shared ? (
                    <Badge variant="success">
                      <Share2 aria-hidden className="size-3" />
                      {t("questions.shared")}
                    </Badge>
                  ) : null}
                  <span className="ms-auto text-xs text-muted-foreground">{t("assess.points", { points: formatNumber(locale, Number(q.default_points)) })}</span>
                </div>
                <p className="mt-2 text-[15px]" dir="auto">
                  {promptExcerpt(q.prompt)}
                </p>
              </>
            );
            return (
              <li key={q.id}>
                {own ? (
                  <Link href={`/dashboard/teacher/questions/${q.id}`} className="block rounded-2xl border bg-card p-4 hover:border-primary">
                    {body}
                  </Link>
                ) : (
                  <div className="rounded-2xl border bg-card p-4">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
