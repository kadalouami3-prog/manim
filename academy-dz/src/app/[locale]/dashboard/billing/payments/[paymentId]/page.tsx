import type { Metadata } from "next";
import { FileText, Paperclip } from "lucide-react";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { CancelPaymentButton, ReceiptUpload, RefreshButton } from "@/components/billing/payment-controls";
import { PaymentStatusBadge } from "@/components/billing/status-badge";
import { PageHeader } from "@/components/dashboard/page-header";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { requireViewer } from "@/lib/auth/session";
import { getPublicSettings } from "@/lib/data/public";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatNumber, localized } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("billing");
  return { title: t("paymentTitle") };
}

const UUID = /^[0-9a-f-]{36}$/i;
type Named = { name_ar: string; name_fr: string | null; name_en: string | null; code?: string } | null;

export default async function PaymentPage({ params, searchParams }: PageProps<"/[locale]/dashboard/billing/payments/[paymentId]">) {
  const [{ paymentId }, sp] = await Promise.all([params, searchParams]);
  if (!UUID.test(paymentId)) notFound();
  const viewer = await requireViewer(`/dashboard/billing/payments/${paymentId}`);
  const [t, locale, settings] = await Promise.all([getTranslations(), getLocale(), getPublicSettings()]);
  const supabase = await createClient();
  const { data: p } = await supabase
    .from("payments")
    .select(
      "id, user_id, purpose, status, method, provider, amount_dzd, discount_dzd, total_dzd, receipt_path, payer_note, review_note, created_at, paid_at, plan_id, course_id, subscription_plans(name_ar, name_fr, name_en, code), courses(title), invoices(id), discount_codes(code)",
    )
    .eq("id", paymentId)
    .eq("user_id", viewer.id)
    .maybeSingle();
  if (!p) notFound();

  const plan = p.subscription_plans as unknown as Named;
  const course = p.courses as unknown as { title: string } | null;
  const inv = p.invoices as unknown as { id: string }[] | { id: string } | null;
  const invoiceId = Array.isArray(inv) ? inv[0]?.id : inv?.id;
  const code = (p.discount_codes as unknown as { code: string } | null)?.code;
  const dzd = (v: number) => t("billing.dzd", { amount: formatNumber(locale, v) });
  const manualOpen = p.provider === "manual" && (p.status === "pending" || p.status === "awaiting_verification");
  const returned = sp.return === "success" ? "success" : sp.return === "failure" ? "failure" : null;
  const retryHref = p.purpose === "subscription" && plan?.code ? `/dashboard/billing/checkout?plan=${encodeURIComponent(plan.code)}` : p.course_id ? `/dashboard/billing/checkout?course=${p.course_id}` : "/dashboard/billing";

  return (
    <>
      <PageHeader
        title={plan ? localized(plan, "name", locale) : (course?.title ?? t("billing.paymentTitle"))}
        subtitle={t("billing.paymentRef", { ref: p.id.slice(0, 8).toUpperCase() })}
        actions={manualOpen ? <CancelPaymentButton paymentId={p.id} /> : null}
      />

      {p.status === "paid" ? (
        <Alert variant="success" className="mb-6">
          {t("billing.paidNotice")}{" "}
          {p.course_id ? (
            <Link href={`/courses/${p.course_id}`} className="font-medium underline">
              {t("billing.openCourse")}
            </Link>
          ) : null}
        </Alert>
      ) : null}
      {p.status === "failed" ? (
        <Alert variant="danger" className="mb-6">
          {p.provider === "manual" ? t("billing.rejectedNotice") : t("billing.onlineFailed")}
          {p.review_note ? <span className="mt-1 block font-medium">{p.review_note}</span> : null}
          <Link href={retryHref} className="mt-1 block font-medium underline">
            {t("billing.tryAgain")}
          </Link>
        </Alert>
      ) : null}
      {p.provider !== "manual" && p.status === "pending" ? (
        <Alert variant={returned === "failure" ? "warning" : "info"} className="mb-6">
          <span className="block">{returned === "failure" ? t("billing.onlineFailed") : t("billing.onlineWaiting")}</span>
          <span className="mt-2 flex flex-wrap gap-2">
            <RefreshButton label={t("billing.checkAgain")} />
            {returned === "failure" ? (
              <Button asChild size="sm" variant="outline">
                <Link href={retryHref}>{t("billing.tryAgain")}</Link>
              </Button>
            ) : null}
          </span>
        </Alert>
      ) : null}
      {p.status === "awaiting_verification" ? <Alert className="mb-6">{t("billing.awaitingNotice")}</Alert> : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="flex flex-col gap-6">
          {manualOpen ? (
            <section aria-labelledby="transfer" className="rounded-2xl border bg-card p-5">
              <h2 id="transfer" className="mb-2 text-lg font-semibold">
                {t("billing.transferTitle")}
              </h2>
              <p className="mb-3 text-sm text-muted-foreground">{t("billing.transferSteps", { amount: dzd(p.total_dzd), ref: p.id.slice(0, 8).toUpperCase() })}</p>
              {settings.bankTransferInstructions ? (
                <div className="mb-5 rounded-xl border bg-surface p-4 text-sm whitespace-pre-line" data-testid="bank-instructions">
                  {settings.bankTransferInstructions}
                </div>
              ) : (
                <Alert variant="warning" className="mb-5">
                  {t("billing.noInstructions")}
                  {settings.supportEmail ? ` ${settings.supportEmail}` : ""}
                </Alert>
              )}
              <ReceiptUpload paymentId={p.id} userId={viewer.id} replacing={Boolean(p.receipt_path)} />
            </section>
          ) : null}
        </div>

        <aside className="order-first flex flex-col gap-3 self-start rounded-2xl border bg-card p-5 text-sm lg:order-none">
          <div className="flex items-center justify-between gap-2">
            <span className="text-muted-foreground">{t("billing.statusLabel")}</span>
            <PaymentStatusBadge status={p.status} />
          </div>
          <dl className="grid gap-2">
            <Row label={t("billing.price")} value={dzd(p.amount_dzd)} />
            {p.discount_dzd > 0 ? <Row label={code ? t("billing.discountApplied", { code }) : t("billing.discount")} value={`−${dzd(p.discount_dzd)}`} /> : null}
            <Row label={t("billing.total")} value={dzd(p.total_dzd)} strong />
            <Row label={t("billing.method")} value={t(`billing.methods.${p.method as "cib"}`)} />
            <Row label={t("billing.createdAt")} value={formatDate(locale, p.created_at, { dateStyle: "medium", timeStyle: "short" })} />
            {p.paid_at ? <Row label={t("billing.paidAt")} value={formatDate(locale, p.paid_at, { dateStyle: "medium", timeStyle: "short" })} /> : null}
          </dl>
          {p.receipt_path ? (
            <a href={`/api/receipts/${p.id}`} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline">
              <Paperclip aria-hidden className="size-4" />
              {t("billing.receipt.view")}
            </a>
          ) : null}
          {p.payer_note ? <p className="text-muted-foreground">“{p.payer_note}”</p> : null}
          {invoiceId ? (
            <Button asChild variant="outline">
              <Link href={`/dashboard/billing/invoices/${invoiceId}`}>
                <FileText aria-hidden />
                {t("billing.invoice.view")}
              </Link>
            </Button>
          ) : null}
          <Button asChild variant="link" className="justify-start">
            <Link href="/dashboard/billing">{t("billing.backToBilling")}</Link>
          </Button>
        </aside>
      </div>
    </>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className={strong ? "flex justify-between gap-2 border-t pt-2 font-bold" : "flex justify-between gap-2"}>
      <dt className={strong ? undefined : "text-muted-foreground"}>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  );
}
