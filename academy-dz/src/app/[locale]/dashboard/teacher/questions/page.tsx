import type { Metadata } from "next";
import { Library, Plus, Search } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, NativeSelect } from "@/components/ui/input";
import { QUESTION_TYPES } from "@/features/assessments/schemas";
import { Link } from "@/i18n/navigation";
import { requireArea } from "@/lib/auth/session";
import { excerpt } from "@/lib/data/assessments";
import { getCurriculum } from "@/lib/data/public";
import { createClient } from "@/lib/supabase/server";
import { formatNumber, localized } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("assess.bank");
  return { title: t("title") };
}

const PAGE_SIZE = 30;

function cleanQuery(value: unknown) {
  return (typeof value === "string" ? value : "").replace(/[,()*%\\:]/g, " ").trim().slice(0, 100);
}

export default async function QuestionBankPage({ searchParams }: PageProps<"/[locale]/dashboard/teacher/questions">) {
  const viewer = await requireArea("teacher");
  const t = await getTranslations();
  const locale = await getLocale();
  const sp = await searchParams;
  const q = cleanQuery(sp.q);
  const type = QUESTION_TYPES.find((x) => x === sp.type);
  const scope = sp.scope === "shared" ? "shared" : "mine";
  const page = Math.max(1, Number.parseInt(typeof sp.page === "string" ? sp.page : "1", 10) || 1);

  const supabase = await createClient();
  let query = supabase
    .from("questions")
    .select("id, type, prompt, subject_id, level_id, default_points, is_shared, author_id, exam_questions(count)", { count: "exact" })
    .order("updated_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  query = scope === "mine" ? query.eq("author_id", viewer.id) : query.neq("author_id", viewer.id).eq("is_shared", true);
  if (type) query = query.eq("type", type);
  if (q) query = query.ilike("prompt", `%${q}%`);
  const [{ data, count, error }, curriculum] = await Promise.all([query, getCurriculum()]);
  const rows = data ?? [];
  const pages = Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE));
  const name = (list: { id: string }[] | undefined, id: string) => {
    const row = list?.find((x) => x.id === id);
    return row ? localized(row, "name", locale) : "";
  };
  const href = (p: number) => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (type) params.set("type", type);
    if (scope !== "mine") params.set("scope", scope);
    if (p > 1) params.set("page", String(p));
    const s = params.toString();
    return `/dashboard/teacher/questions${s ? `?${s}` : ""}`;
  };

  return (
    <>
      <PageHeader
        title={t("assess.bank.title")}
        subtitle={t("assess.bank.subtitle")}
        actions={
          <Button asChild>
            <Link href="/dashboard/teacher/questions/new">
              <Plus aria-hidden />
              {t("assess.bank.new")}
            </Link>
          </Button>
        }
      />
      <form className="mb-4 grid gap-2 sm:grid-cols-[1fr_12rem_10rem_auto]" role="search">
        <Input type="search" name="q" defaultValue={q} placeholder={t("assess.bank.search")} aria-label={t("assess.bank.search")} />
        <NativeSelect name="type" defaultValue={type ?? ""} aria-label={t("assess.question.type")}>
          <option value="">{t("assess.bank.allTypes")}</option>
          {QUESTION_TYPES.map((x) => (
            <option key={x} value={x}>
              {t(`assess.question.types.${x}`)}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect name="scope" defaultValue={scope} aria-label={t("assess.bank.scope")}>
          <option value="mine">{t("assess.bank.mine")}</option>
          <option value="shared">{t("assess.bank.shared")}</option>
        </NativeSelect>
        <Button type="submit" variant="outline">
          <Search aria-hidden />
          {t("assess.bank.filter")}
        </Button>
      </form>
      {error ? <Alert variant="danger">{t("errors.genericText")}</Alert> : null}
      {rows.length === 0 && !error ? (
        <EmptyState
          icon={Library}
          title={q || type || scope === "shared" ? t("assess.bank.noResults") : t("assess.bank.empty")}
          action={
            <Button asChild>
              <Link href="/dashboard/teacher/questions/new">{t("assess.bank.new")}</Link>
            </Button>
          }
        >
          {t("assess.bank.emptyText")}
        </EmptyState>
      ) : (
        <ul className="flex flex-col gap-2">
          {rows.map((row) => {
            const used = (row.exam_questions as unknown as { count: number }[] | null)?.[0]?.count ?? 0;
            return (
              <li key={row.id}>
                <Link href={`/dashboard/teacher/questions/${row.id}`} className="block rounded-2xl border bg-card p-4 transition-colors hover:border-ink-300">
                  <div className="mb-1.5 flex flex-wrap items-center gap-2">
                    <Badge variant="outline">{t(`assess.question.types.${row.type}`)}</Badge>
                    <span className="text-xs text-muted-foreground">
                      {name(curriculum?.levels, row.level_id ?? "")} · {name(curriculum?.subjects, row.subject_id)}
                    </span>
                    {row.is_shared ? <Badge>{t("assess.bank.sharedBadge")}</Badge> : null}
                    <span className="ms-auto text-xs text-muted-foreground">
                      {t("assess.bank.points", { count: Number(row.default_points) })} · {t("assess.bank.used", { count: used })}
                    </span>
                  </div>
                  <p className="text-sm" dir="auto">
                    {excerpt(row.prompt, 220)}
                  </p>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {pages > 1 ? (
        <nav className="mt-4 flex items-center justify-between gap-2" aria-label={t("assess.bank.pagination")}>
          {page > 1 ? (
            <Button asChild variant="outline" size="sm">
              <Link href={href(page - 1)}>{t("assess.bank.previous")}</Link>
            </Button>
          ) : (
            <span />
          )}
          <span className="text-sm text-muted-foreground">
            {formatNumber(locale, page)} / {formatNumber(locale, pages)}
          </span>
          {page < pages ? (
            <Button asChild variant="outline" size="sm">
              <Link href={href(page + 1)}>{t("assess.bank.next")}</Link>
            </Button>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </>
  );
}
