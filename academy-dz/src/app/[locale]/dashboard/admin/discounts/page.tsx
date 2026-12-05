import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { DiscountForm, DiscountRowActions } from "@/components/billing/discount-admin";
import { PageHeader } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { requireArea } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatNumber, localized } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("adminDiscounts");
  return { title: t("title") };
}

export default async function AdminDiscountsPage() {
  await requireArea("admin");
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  const supabase = await createClient();
  const [{ data, error }, { data: plans }] = await Promise.all([
    supabase
      .from("discount_codes")
      .select("id, code, description, discount_type, value, applies_to, plan_id, max_redemptions, per_user_limit, valid_from, valid_until, is_active, discount_redemptions(count)")
      .order("created_at", { ascending: false })
      .limit(200),
    supabase.from("subscription_plans").select("id, name_ar, name_fr, name_en").order("sort_order"),
  ]);
  const planOptions = (plans ?? []).map((p) => ({ id: p.id as string, name: localized(p, "name", locale) }));
  const n = (v: number) => formatNumber(locale, v);
  const nowMs = currentTime();

  return (
    <>
      <PageHeader title={t("adminDiscounts.title")} subtitle={t("adminDiscounts.subtitle")} />
      <section aria-labelledby="new-code" className="mb-8 max-w-3xl rounded-2xl border bg-card p-4">
        <h2 id="new-code" className="mb-3 text-lg font-semibold">
          {t("adminDiscounts.new")}
        </h2>
        <DiscountForm plans={planOptions} />
      </section>
      <section aria-labelledby="all-codes">
        <h2 id="all-codes" className="mb-3 text-lg font-semibold">
          {t("adminDiscounts.list")}
        </h2>
        {error ? <Alert variant="danger">{t("errors.genericText")}</Alert> : null}
        {!error && (data ?? []).length === 0 ? <p className="text-sm text-muted-foreground">{t("adminDiscounts.empty")}</p> : null}
        <ul className="flex flex-col gap-2">
          {(data ?? []).map((d) => {
            const used = (d.discount_redemptions as unknown as { count: number }[])?.[0]?.count ?? 0;
            const expired = d.valid_until && new Date(d.valid_until).getTime() <= nowMs;
            const exhausted = d.max_redemptions !== null && used >= d.max_redemptions;
            return (
              <li key={d.id} className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-4">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">
                    <span dir="ltr" className="font-mono">
                      {d.code}
                    </span>
                    <Badge variant="outline">{d.discount_type === "percent" ? `${n(d.value)}%` : t("billing.dzd", { amount: n(d.value) })}</Badge>
                    {!d.is_active ? (
                      <Badge variant="warning">{t("adminDiscounts.inactive")}</Badge>
                    ) : expired ? (
                      <Badge variant="outline">{t("adminDiscounts.expired")}</Badge>
                    ) : exhausted ? (
                      <Badge variant="outline">{t("adminDiscounts.exhausted")}</Badge>
                    ) : (
                      <Badge variant="success">{t("adminDiscounts.usable")}</Badge>
                    )}
                  </p>
                  {d.description ? <p className="text-sm text-muted-foreground">{d.description}</p> : null}
                  <p className="text-xs text-muted-foreground">
                    {t(`adminDiscounts.applies.${d.applies_to as "all"}`)}
                    {d.plan_id ? ` · ${planOptions.find((p) => p.id === d.plan_id)?.name ?? "—"}` : ""} ·{" "}
                    {t("adminDiscounts.used", { used: n(used), max: d.max_redemptions === null ? "∞" : n(d.max_redemptions) })}
                    {d.valid_until ? ` · ${t("adminDiscounts.until", { date: formatDate(locale, d.valid_until, { dateStyle: "medium", timeStyle: "short" }) })}` : ""}
                  </p>
                </div>
                <DiscountRowActions id={d.id} active={d.is_active} code={d.code} />
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}

function currentTime() {
  return Date.now();
}
