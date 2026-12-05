import type { Metadata } from "next";
import { ScrollText } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { NativeSelect } from "@/components/ui/input";
import { Link } from "@/i18n/navigation";
import { requireArea } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("admin.audit");
  return { title: t("title") };
}

const PAGE_SIZE = 30;
const ENTITIES = [
  "profiles",
  "user_roles",
  "platform_settings",
  "teacher_applications",
  "courses",
  "payments",
  "subscriptions",
  "subscription_plans",
  "discount_codes",
  "enrollments",
  "content_reports",
  "exams",
  "exam_attempts",
] as const;
const ACTIONS = ["insert", "update", "delete", "approve", "reject", "grade", "regrade", "publish_results"];

interface AuditRow {
  id: number;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  old_data: unknown;
  new_data: unknown;
  created_at: string;
}

export default async function AuditPage({ searchParams }: PageProps<"/[locale]/dashboard/admin/audit">) {
  await requireArea("admin");
  const t = await getTranslations();
  const locale = await getLocale();
  const sp = await searchParams;
  const entity = ENTITIES.find((e) => e === sp.entity);
  const page = Math.max(1, Number.parseInt(typeof sp.page === "string" ? sp.page : "1", 10) || 1);

  const supabase = await createClient();
  let query = supabase
    .from("audit_logs")
    .select("id, actor_id, action, entity_type, entity_id, old_data, new_data, created_at")
    .order("id", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  if (entity) query = query.eq("entity_type", entity);
  const { data, error } = await query;
  const all = (data ?? []) as AuditRow[];
  const hasMore = all.length > PAGE_SIZE;
  const rows = all.slice(0, PAGE_SIZE);

  const actorIds = [...new Set(rows.map((r) => r.actor_id).filter((id): id is string => Boolean(id)))];
  const { data: actors } = actorIds.length
    ? await supabase.from("profiles").select("id, full_name, email").in("id", actorIds)
    : { data: [] as { id: string; full_name: string; email: string | null }[] };
  const actorName = new Map((actors ?? []).map((a) => [a.id, a.full_name || a.email || "—"]));

  const href = (p: number) => {
    const params = new URLSearchParams();
    if (entity) params.set("entity", entity);
    if (p > 1) params.set("page", String(p));
    const s = params.toString();
    return `/dashboard/admin/audit${s ? `?${s}` : ""}`;
  };
  const entityLabel = (e: string) => ((ENTITIES as readonly string[]).includes(e) ? t(`admin.audit.entities.${e}`) : e);
  const actionLabel = (a: string) => {
    const base = a.startsWith("moderate:") ? a.slice(9) : a;
    return ACTIONS.includes(base) ? t(`admin.audit.actions.${base}`) : a;
  };

  return (
    <>
      <PageHeader title={t("admin.audit.title")} subtitle={t("admin.audit.subtitle")} />
      <form method="get" className="mb-4 flex flex-wrap items-center gap-2 rounded-2xl border bg-card p-3">
        <NativeSelect name="entity" defaultValue={entity ?? ""} aria-label={t("admin.audit.entity")} className="w-auto min-w-48 flex-1 sm:flex-none">
          <option value="">{t("admin.audit.allEntities")}</option>
          {ENTITIES.map((e) => (
            <option key={e} value={e}>
              {t(`admin.audit.entities.${e}`)}
            </option>
          ))}
        </NativeSelect>
        <Button type="submit" variant="outline">
          {t("admin.audit.filter")}
        </Button>
      </form>

      {error ? <Alert variant="danger">{t("errors.genericText")}</Alert> : null}
      {rows.length === 0 && !error ? (
        <EmptyState className="bg-card" icon={ScrollText} title={t("admin.audit.empty")} />
      ) : (
        <ol className="flex flex-col gap-2">
          {rows.map((row) => (
            <li key={row.id} className="rounded-2xl border bg-card px-4 py-3">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <Badge variant={row.action === "delete" || row.action === "reject" ? "danger" : row.action === "insert" || row.action === "approve" ? "success" : "default"}>
                  {actionLabel(row.action)}
                </Badge>
                <span className="font-medium">{entityLabel(row.entity_type)}</span>
                <span className="text-muted-foreground">·</span>
                <span className="text-muted-foreground">
                  {t("admin.audit.actor")}: {row.actor_id ? (actorName.get(row.actor_id) ?? "—") : t("admin.audit.system")}
                </span>
                <time className="ms-auto text-xs text-muted-foreground" dateTime={row.created_at}>
                  {formatDate(locale, row.created_at, { dateStyle: "medium", timeStyle: "short" })}
                </time>
              </div>
              {row.old_data || row.new_data ? (
                <details className="mt-2 text-sm">
                  <summary className="cursor-pointer text-primary">{t("admin.audit.details")}</summary>
                  <div className="mt-2 grid gap-2 md:grid-cols-2">
                    {row.old_data ? (
                      <div>
                        <p className="mb-1 text-xs font-semibold text-muted-foreground">{t("admin.audit.before")}</p>
                        <pre dir="ltr" className="max-h-64 overflow-auto rounded-lg bg-surface p-2 text-xs">
                          {JSON.stringify(row.old_data, null, 2)}
                        </pre>
                      </div>
                    ) : null}
                    {row.new_data ? (
                      <div>
                        <p className="mb-1 text-xs font-semibold text-muted-foreground">{t("admin.audit.after")}</p>
                        <pre dir="ltr" className="max-h-64 overflow-auto rounded-lg bg-surface p-2 text-xs">
                          {JSON.stringify(row.new_data, null, 2)}
                        </pre>
                      </div>
                    ) : null}
                  </div>
                </details>
              ) : null}
            </li>
          ))}
        </ol>
      )}

      {page > 1 || hasMore ? (
        <nav className="mt-4 flex items-center justify-between gap-2" aria-label={t("admin.audit.title")}>
          {page > 1 ? (
            <Button asChild variant="outline">
              <Link href={href(page - 1)}>{t("admin.users.previous")}</Link>
            </Button>
          ) : (
            <span />
          )}
          {hasMore ? (
            <Button asChild variant="outline">
              <Link href={href(page + 1)}>{t("admin.users.next")}</Link>
            </Button>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </>
  );
}
