import type { Metadata } from "next";
import { CalendarClock, CreditCard, FileText, Receipt } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { PaymentStatusBadge } from "@/components/billing/status-badge";
import { PageHeader } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { subscriptionState } from "@/features/billing/schemas";
import { Link } from "@/i18n/navigation";
import { requireViewer } from "@/lib/auth/session";
import { planCovers } from "@/lib/data/billing";
import { getCurriculum, getPlans } from "@/lib/data/public";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatNumber, localized } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("billing");
  return { title: t("title") };
}

type Named = { name_ar: string; name_fr: string | null; name_en: string | null } | null;

export default async function BillingPage() {
  const viewer = await requireViewer("/dashboard/billing");
  const [t, locale, allPlans, curriculum] = await Promise.all([getTranslations(), getLocale(), getPlans(), getCurriculum()]);
  const supabase = await createClient();
  const [subs, payments, studentProfile] = await Promise.all([
    supabase
      .from("subscriptions")
      .select("id, status, starts_at, ends_at, granted_by, subscription_plans(name_ar, name_fr, name_en)")
      .eq("user_id", viewer.id)
      .order("ends_at", { ascending: false })
      .limit(20),
    supabase
      .from("payments")
      .select("id, purpose, status, method, total_dzd, created_at, subscription_plans(name_ar, name_fr, name_en), courses(title), invoices(id)")
      .eq("user_id", viewer.id)
      .order("created_at", { ascending: false })
      .limit(50),
    supabase.from("student_profiles").select("level_id").eq("user_id", viewer.id).maybeSingle(),
  ]);
  // Plans for the student's own level first; plans that do not cover it are not offered here.
  const level = curriculum?.levels.find((l) => l.id === studentProfile.data?.level_id);
  const plans = level ? (allPlans ?? []).filter((p) => planCovers(p, level)) : allPlans;
  const now = currentTime();
  const dzd = (v: number) => t("billing.dzd", { amount: formatNumber(locale, v) });
  const date = (v: string) => formatDate(locale, v);
  const rows = (subs.data ?? []).map((s) => ({ ...s, state: subscriptionState(s, now), plan: s.subscription_plans as unknown as Named }));
  const current = rows.filter((s) => s.state === "active" || s.state === "upcoming");
  const past = rows.filter((s) => s.state === "expired" || s.state === "cancelled");

  return (
    <>
      <PageHeader title={t("billing.title")} subtitle={t("billing.subtitle")} />
      {subs.error || payments.error ? <Alert variant="danger" className="mb-6">{t("errors.genericText")}</Alert> : null}

      <section aria-labelledby="my-subscription" className="mb-8">
        <h2 id="my-subscription" className="mb-3 text-lg font-semibold">
          {t("billing.mySubscription")}
        </h2>
        {current.length ? (
          <ul className="grid gap-3 md:grid-cols-2">
            {current.map((s) => (
              <li key={s.id} className="flex items-start gap-3 rounded-2xl border border-success/40 bg-card p-4">
                <CalendarClock aria-hidden className="mt-0.5 size-5 text-success" />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">
                    {s.plan ? localized(s.plan, "name", locale) : "—"}
                    <Badge variant={s.state === "active" ? "success" : "default"}>{t(`billing.subStates.${s.state}`)}</Badge>
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {s.state === "active" ? t("billing.activeUntil", { date: date(s.ends_at) }) : t("billing.startsOn", { date: date(s.starts_at) })}
                  </p>
                  {s.granted_by ? <p className="text-xs text-muted-foreground">{t("billing.grantedByStaff")}</p> : null}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="rounded-2xl border bg-card p-4 text-sm text-muted-foreground">{t("billing.noSubscription")}</p>
        )}
        {past.length ? (
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer text-muted-foreground">{t("billing.pastSubscriptions", { count: past.length })}</summary>
            <ul className="mt-2 flex flex-col gap-1">
              {past.map((s) => (
                <li key={s.id} className="flex flex-wrap gap-2">
                  <span>{s.plan ? localized(s.plan, "name", locale) : "—"}</span>
                  <span className="text-muted-foreground">
                    {date(s.starts_at)} → {date(s.ends_at)}
                  </span>
                  <Badge variant="outline">{t(`billing.subStates.${s.state}`)}</Badge>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </section>

      {plans?.length ? (
        <section aria-labelledby="plans" className="mb-8">
          <h2 id="plans" className="mb-3 text-lg font-semibold">
            {current.length ? t("billing.renewOrUpgrade") : t("billing.choosePlan")}
          </h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {plans.map((p) => {
              const description = localized(p, "description", locale);
              return (
                <li key={p.id} className="flex flex-col rounded-2xl border bg-card p-4">
                  <p className="font-semibold">{localized(p, "name", locale)}</p>
                  {description ? <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{description}</p> : null}
                  <p className="mt-3 flex items-baseline gap-1.5">
                    <span className="text-xl font-bold">{dzd(p.price_dzd)}</span>
                    <span className="text-xs text-muted-foreground">{t("landing.pricing.perPeriod", { days: p.duration_days })}</span>
                  </p>
                  <Button asChild className="mt-4" variant="outline">
                    <Link href={`/dashboard/billing/checkout?plan=${encodeURIComponent(p.code)}`}>
                      <CreditCard aria-hidden />
                      {t("billing.subscribe")}
                    </Link>
                  </Button>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="payments">
        <h2 id="payments" className="mb-3 text-lg font-semibold">
          {t("billing.payments")}
        </h2>
        {(payments.data ?? []).length === 0 ? (
          <EmptyState className="bg-card" icon={Receipt} title={t("billing.noPayments")}>
            {t("billing.noPaymentsText")}
          </EmptyState>
        ) : (
          <ul className="divide-y rounded-2xl border bg-card">
            {(payments.data ?? []).map((p) => {
              const plan = p.subscription_plans as unknown as Named;
              const course = p.courses as unknown as { title: string } | null;
              const invoice = (p.invoices as unknown as { id: string }[] | { id: string } | null) ?? null;
              const invoiceId = Array.isArray(invoice) ? invoice[0]?.id : invoice?.id;
              return (
                <li key={p.id} className="flex flex-wrap items-center gap-3 p-4">
                  <div className="min-w-0 flex-1">
                    <Link href={`/dashboard/billing/payments/${p.id}`} className="font-medium hover:underline">
                      {plan ? localized(plan, "name", locale) : (course?.title ?? t("billing.purpose.course"))}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {date(p.created_at)} · {t(`billing.methods.${p.method as "cib"}`)}
                    </p>
                  </div>
                  <span className="font-semibold tabular-nums">{dzd(p.total_dzd)}</span>
                  <PaymentStatusBadge status={p.status} />
                  {invoiceId ? (
                    <Button asChild variant="ghost" size="sm">
                      <Link href={`/dashboard/billing/invoices/${invoiceId}`}>
                        <FileText aria-hidden />
                        {t("billing.invoice.short")}
                      </Link>
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </>
  );
}

function currentTime() {
  return Date.now();
}
