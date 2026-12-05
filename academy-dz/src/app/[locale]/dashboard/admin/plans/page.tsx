import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { EMPTY_PLAN, PlanForm, PlanRowActions } from "@/components/billing/plan-admin";
import { PageHeader } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { requireArea } from "@/lib/auth/session";
import { getCurriculum } from "@/lib/data/public";
import { createClient } from "@/lib/supabase/server";
import { formatNumber, localized } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("adminPlans");
  return { title: t("title") };
}

export default async function AdminPlansPage() {
  await requireArea("admin");
  const [t, locale, curriculum] = await Promise.all([getTranslations(), getLocale(), getCurriculum()]);
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("subscription_plans")
    .select("id, code, name_ar, name_fr, name_en, description_ar, description_fr, description_en, billing_interval, duration_days, price_dzd, cycle, level_id, is_active, sort_order, subscriptions(count)")
    .order("sort_order")
    .order("price_dzd");
  const levels = (curriculum?.levels ?? []).map((l) => ({ id: l.id, name: localized(l, "name", locale) }));
  const scopeLabel = (p: { cycle: string | null; level_id: string | null }) =>
    p.level_id ? (levels.find((l) => l.id === p.level_id)?.name ?? "—") : p.cycle ? t(`adminPlans.scopes.${p.cycle as "middle"}`) : t("adminPlans.scopes.all");

  return (
    <>
      <PageHeader title={t("adminPlans.title")} subtitle={t("adminPlans.subtitle")} />
      <section aria-labelledby="new-plan" className="mb-8 max-w-3xl rounded-2xl border bg-card p-4">
        <h2 id="new-plan" className="mb-3 text-lg font-semibold">
          {t("adminPlans.new")}
        </h2>
        <PlanForm initial={EMPTY_PLAN} levels={levels} />
      </section>

      <section aria-labelledby="all-plans">
        <h2 id="all-plans" className="mb-3 text-lg font-semibold">
          {t("adminPlans.list")}
        </h2>
        {error ? <Alert variant="danger">{t("errors.genericText")}</Alert> : null}
        {!error && (data ?? []).length === 0 ? <p className="text-sm text-muted-foreground">{t("adminPlans.empty")}</p> : null}
        <ul className="flex flex-col gap-3">
          {(data ?? []).map((p) => {
            const subs = (p.subscriptions as unknown as { count: number }[])?.[0]?.count ?? 0;
            const name = localized(p, "name", locale);
            return (
              <li key={p.id} className="rounded-2xl border bg-card p-4">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 font-semibold">
                      {name}
                      {p.is_active ? <Badge variant="success">{t("adminPlans.visible")}</Badge> : <Badge variant="warning">{t("adminPlans.hidden")}</Badge>}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {t("billing.dzd", { amount: formatNumber(locale, p.price_dzd) })} · {t("landing.pricing.perPeriod", { days: p.duration_days })} · {scopeLabel(p)} ·{" "}
                      <span dir="ltr">{p.code}</span>
                    </p>
                    <p className="text-xs text-muted-foreground">{t("adminPlans.subscriptions", { count: subs })}</p>
                  </div>
                  <PlanRowActions id={p.id} active={p.is_active} name={name} />
                </div>
                <details className="mt-3">
                  <summary className="cursor-pointer text-sm font-medium text-primary">{t("adminPlans.edit")}</summary>
                  <div className="mt-3 border-t pt-3">
                    <PlanForm
                      levels={levels}
                      initial={{
                        id: p.id,
                        code: p.code,
                        nameAr: p.name_ar,
                        nameFr: p.name_fr ?? "",
                        nameEn: p.name_en ?? "",
                        descriptionAr: p.description_ar ?? "",
                        descriptionFr: p.description_fr ?? "",
                        descriptionEn: p.description_en ?? "",
                        billingInterval: p.billing_interval,
                        durationDays: String(p.duration_days),
                        priceDzd: String(p.price_dzd),
                        scope: p.level_id ? `level:${p.level_id}` : p.cycle ? `cycle:${p.cycle}` : "all",
                        sortOrder: String(p.sort_order),
                        isActive: p.is_active,
                      }}
                    />
                  </div>
                </details>
              </li>
            );
          })}
        </ul>
      </section>
    </>
  );
}
