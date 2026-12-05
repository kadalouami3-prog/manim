import type { Metadata } from "next";
import { Search, Users } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input, NativeSelect } from "@/components/ui/input";
import { Link } from "@/i18n/navigation";
import { requireArea } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatNumber } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("admin.users");
  return { title: t("title") };
}

const PAGE_SIZE = 20;
const ROLES = ["super_admin", "content_manager", "teacher", "student"] as const;

/** Removes characters that have a meaning in PostgREST filter syntax. */
function cleanQuery(value: string | undefined) {
  return (value ?? "").replace(/[,()*%\\:]/g, " ").trim().slice(0, 100);
}

export default async function UsersPage({ searchParams }: PageProps<"/[locale]/dashboard/admin/users">) {
  await requireArea("admin");
  const t = await getTranslations();
  const locale = await getLocale();
  const sp = await searchParams;
  const q = cleanQuery(typeof sp.q === "string" ? sp.q : undefined);
  const role = ROLES.find((r) => r === sp.role);
  const status = sp.status === "active" || sp.status === "suspended" ? sp.status : undefined;
  const page = Math.max(1, Number.parseInt(typeof sp.page === "string" ? sp.page : "1", 10) || 1);

  const supabase = await createClient();
  let query = supabase
    .from("profiles")
    .select(role ? "id, full_name, email, status, created_at, filter:user_roles!user_roles_user_id_fkey!inner(role)" : "id, full_name, email, status, created_at", {
      count: "exact",
    })
    .order("created_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (q) query = query.or(`full_name.ilike.%${q}%,email.ilike.%${q}%`);
  if (role) query = query.eq("filter.role", role);
  if (status) query = query.eq("status", status);
  const { data, count, error } = await query;
  const rows = (data ?? []) as unknown as { id: string; full_name: string; email: string; status: string; created_at: string }[];

  const ids = rows.map((r) => r.id);
  const { data: roleRows } = ids.length
    ? await supabase.from("user_roles").select("user_id, role").in("user_id", ids)
    : { data: [] as { user_id: string; role: string }[] };
  const rolesByUser = new Map<string, string[]>();
  for (const r of roleRows ?? []) rolesByUser.set(r.user_id, [...(rolesByUser.get(r.user_id) ?? []), r.role]);

  const total = count ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const href = (p: number) => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (role) params.set("role", role);
    if (status) params.set("status", status);
    if (p > 1) params.set("page", String(p));
    const s = params.toString();
    return `/dashboard/admin/users${s ? `?${s}` : ""}`;
  };

  return (
    <>
      <PageHeader title={t("admin.users.title")} subtitle={t("admin.users.subtitle")} />
      <form method="get" className="mb-4 grid gap-2 rounded-2xl border bg-card p-3 sm:grid-cols-[1fr_auto_auto_auto]">
        <label className="sr-only" htmlFor="q">
          {t("admin.users.search")}
        </label>
        <Input id="q" name="q" defaultValue={q} placeholder={t("admin.users.search")} type="search" />
        <NativeSelect name="role" defaultValue={role ?? ""} aria-label={t("admin.users.allRoles")}>
          <option value="">{t("admin.users.allRoles")}</option>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {t(`roles.${r}`)}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect name="status" defaultValue={status ?? ""} aria-label={t("admin.users.allStatuses")}>
          <option value="">{t("admin.users.allStatuses")}</option>
          <option value="active">{t("admin.users.active")}</option>
          <option value="suspended">{t("admin.users.suspended")}</option>
        </NativeSelect>
        <Button type="submit" size="lg">
          <Search aria-hidden />
          {t("admin.users.searchButton")}
        </Button>
      </form>

      {error ? <Alert variant="danger">{t("errors.genericText")}</Alert> : null}
      <p className="mb-3 text-sm text-muted-foreground" aria-live="polite">
        {t("admin.users.results", { count: total })}
      </p>

      {rows.length === 0 && !error ? (
        <EmptyState className="bg-card" icon={Users} title={t("admin.users.empty")} />
      ) : (
        <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
          {rows.map((u) => {
            const roles = rolesByUser.get(u.id) ?? [];
            return (
              <li key={u.id}>
                <Link href={`/dashboard/admin/users/${u.id}`} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 hover:bg-surface">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{u.full_name || "—"}</p>
                    <p className="truncate text-sm text-muted-foreground" dir="ltr">
                      {u.email}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {roles.map((r) => (
                      <Badge key={r}>{t(`roles.${r}`)}</Badge>
                    ))}
                    {roles.length === 0 ? <Badge variant="warning">{t("admin.users.noRole")}</Badge> : null}
                    {u.status === "suspended" ? <Badge variant="danger">{t("admin.users.suspended")}</Badge> : null}
                    <span className="text-xs text-muted-foreground">{formatDate(locale, u.created_at)}</span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {pages > 1 ? (
        <nav className="mt-4 flex items-center justify-between gap-2" aria-label={t("admin.users.page", { page, pages })}>
          {page > 1 ? (
            <Button asChild variant="outline">
              <Link href={href(page - 1)}>{t("admin.users.previous")}</Link>
            </Button>
          ) : (
            <span />
          )}
          <span className="text-sm text-muted-foreground">
            {t("admin.users.page", { page: formatNumber(locale, page), pages: formatNumber(locale, pages) })}
          </span>
          {page < pages ? (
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
