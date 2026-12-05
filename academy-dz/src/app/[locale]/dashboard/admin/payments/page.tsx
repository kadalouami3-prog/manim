import type { Metadata } from "next";
import { Banknote, Clock, CreditCard, Paperclip, Users } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { PaymentStatusBadge } from "@/components/billing/status-badge";
import { VerifyControls } from "@/components/billing/verify-controls";
import { PageHeader, StatCard } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { PAYMENT_STATUSES } from "@/features/billing/schemas";
import { Link } from "@/i18n/navigation";
import { hasPermission, requireArea } from "@/lib/auth/session";
import { onlinePaymentAvailable } from "@/lib/data/billing";
import { createClient } from "@/lib/supabase/server";
import { cn, formatDate, formatNumber, localized } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("adminPayments");
  return { title: t("title") };
}

const FILTERS = ["awaiting_verification", "pending", "paid", "all"] as const;
type Named = { name_ar: string; name_fr: string | null; name_en: string | null } | null;

export default async function AdminPaymentsPage({ searchParams }: PageProps<"/[locale]/dashboard/admin/payments">) {
  const viewer = await requireArea("admin");
  const sp = await searchParams;
  const filter = FILTERS.find((f) => f === sp.status) ?? (PAYMENT_STATUSES.find((s) => s === sp.status) as string | undefined) ?? "awaiting_verification";
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  const supabase = await createClient();
  let query = supabase
    .from("payments")
    .select(
      "id, purpose, status, method, provider, total_dzd, discount_dzd, receipt_path, payer_note, review_note, created_at, paid_at, profiles!payments_user_id_fkey(full_name, email), subscription_plans(name_ar, name_fr, name_en), courses(title)",
    )
    .order("created_at", { ascending: filter === "awaiting_verification" })
    .limit(100);
  if (filter !== "all") query = query.eq("status", filter);
  const [{ data, error }, { data: stats }] = await Promise.all([query, supabase.rpc("billing_stats")]);
  const s = (stats as { awaiting: number; pending_online: number; paid_month_count: number; paid_month_dzd: number; active_subscribers: number }[] | null)?.[0];
  const n = (v: number) => formatNumber(locale, v);
  const dzd = (v: number) => t("billing.dzd", { amount: n(v) });
  const canVerify = hasPermission(viewer, "payments.verify");

  return (
    <>
      <PageHeader title={t("adminPayments.title")} subtitle={t("adminPayments.subtitle")} />
      {s ? (
        <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label={t("adminPayments.stats.awaiting")} value={n(s.awaiting)} icon={<Clock aria-hidden />} tone="warning" />
          <StatCard label={t("adminPayments.stats.revenue")} value={dzd(Number(s.paid_month_dzd))} icon={<Banknote aria-hidden />} tone="flag" />
          <StatCard label={t("adminPayments.stats.paidCount")} value={n(s.paid_month_count)} icon={<CreditCard aria-hidden />} />
          <StatCard label={t("adminPayments.stats.subscribers")} value={n(s.active_subscribers)} icon={<Users aria-hidden />} />
        </div>
      ) : null}
      {!onlinePaymentAvailable() ? <Alert className="mb-6">{t("adminPayments.onlineNotConfigured")}</Alert> : null}

      <nav aria-label={t("adminPayments.filter")} className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f}
            href={f === "awaiting_verification" ? "/dashboard/admin/payments" : `/dashboard/admin/payments?status=${f}`}
            aria-current={filter === f ? "page" : undefined}
            className={cn("rounded-full border px-3 py-1.5 text-sm", filter === f ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-surface")}
          >
            {t(`adminPayments.filters.${f}`)}
          </Link>
        ))}
      </nav>

      {error ? <Alert variant="danger">{t("errors.genericText")}</Alert> : null}
      {!error && (data ?? []).length === 0 ? <p className="rounded-2xl border bg-card p-6 text-center text-muted-foreground">{t("adminPayments.empty")}</p> : null}
      <ul className="flex flex-col gap-3">
        {(data ?? []).map((p) => {
          const payer = p.profiles as unknown as { full_name: string; email: string | null } | null;
          const plan = p.subscription_plans as unknown as Named;
          const course = p.courses as unknown as { title: string } | null;
          const item = plan ? localized(plan, "name", locale) : (course?.title ?? "—");
          const who = payer?.full_name || payer?.email || "—";
          const label = `${who} · ${item}`;
          return (
            <li key={p.id} className="flex flex-col gap-3 rounded-2xl border bg-card p-4 md:flex-row md:items-start" data-testid="payment-row">
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  {who}
                  <PaymentStatusBadge status={p.status} />
                </p>
                {payer?.email ? (
                  <p className="text-xs text-muted-foreground" dir="ltr">
                    {payer.email}
                  </p>
                ) : null}
                <p className="mt-1 text-sm">
                  {item} · <span className="font-semibold tabular-nums">{dzd(p.total_dzd)}</span>
                  {p.discount_dzd > 0 ? <span className="text-muted-foreground"> ({t("adminPayments.withDiscount", { amount: dzd(p.discount_dzd) })})</span> : null}
                </p>
                <p className="text-xs text-muted-foreground">
                  {t(`billing.methods.${p.method as "cib"}`)} · {t("billing.paymentRef", { ref: p.id.slice(0, 8).toUpperCase() })} · {formatDate(locale, p.created_at, { dateStyle: "medium", timeStyle: "short" })}
                </p>
                {p.payer_note ? <p className="mt-1 text-sm text-muted-foreground">“{p.payer_note}”</p> : null}
                {p.review_note ? <p className="mt-1 text-sm">{t("adminPayments.reviewNote", { note: p.review_note })}</p> : null}
                {p.receipt_path ? (
                  <a href={`/api/receipts/${p.id}`} target="_blank" rel="noopener" className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline">
                    <Paperclip aria-hidden className="size-4" />
                    {t("billing.receipt.view")}
                  </a>
                ) : null}
              </div>
              {canVerify && p.provider === "manual" && (p.status === "awaiting_verification" || p.status === "pending") ? (
                <div className="md:w-72">
                  {!p.receipt_path ? <p className="mb-2 text-xs text-warning">{t("adminPayments.noReceipt")}</p> : null}
                  <VerifyControls paymentId={p.id} label={label} />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </>
  );
}
