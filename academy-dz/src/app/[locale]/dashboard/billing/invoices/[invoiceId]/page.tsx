import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Logo } from "@/components/brand/logo";
import { PrintButton } from "@/components/billing/payment-controls";
import { Button } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { requireViewer } from "@/lib/auth/session";
import { getPublicSettings } from "@/lib/data/public";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatNumber } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("billing.invoice");
  return { title: t("title") };
}

const UUID = /^[0-9a-f-]{36}$/i;

/** Printable invoice; Row Level Security limits it to the payer and billing staff. */
export default async function InvoicePage({ params }: PageProps<"/[locale]/dashboard/billing/invoices/[invoiceId]">) {
  const { invoiceId } = await params;
  if (!UUID.test(invoiceId)) notFound();
  await requireViewer(`/dashboard/billing/invoices/${invoiceId}`);
  const [t, locale, settings] = await Promise.all([getTranslations("billing"), getLocale(), getPublicSettings()]);
  const supabase = await createClient();
  const { data: inv } = await supabase
    .from("invoices")
    .select("id, invoice_number, issued_at, billed_name, billed_email, description, subtotal_dzd, discount_dzd, total_dzd, payments(id, method, paid_at)")
    .eq("id", invoiceId)
    .maybeSingle();
  if (!inv) notFound();
  const pay = inv.payments as unknown as { id: string; method: string; paid_at: string | null } | null;
  const dzd = (v: number) => t("dzd", { amount: formatNumber(locale, v) });

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-4 flex flex-wrap justify-between gap-2 print:hidden">
        <Button asChild variant="link">
          <Link href={pay ? `/dashboard/billing/payments/${pay.id}` : "/dashboard/billing"}>{t("backToBilling")}</Link>
        </Button>
        <PrintButton />
      </div>
      <article className="rounded-2xl border bg-card p-6 sm:p-10 print:border-0 print:p-0" aria-labelledby="invoice-title">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b pb-6">
          <div>
            <Logo />
            {settings.supportEmail ? (
              <p className="mt-2 text-sm text-muted-foreground">
                <span dir="ltr">{settings.supportEmail}</span>
              </p>
            ) : null}
          </div>
          <div className="text-end">
            <h1 id="invoice-title" className="text-2xl font-bold">
              {t("invoice.title")}
            </h1>
            <p className="font-mono text-sm" dir="ltr">
              {inv.invoice_number}
            </p>
            <p className="text-sm text-muted-foreground">{t("invoice.issued", { date: formatDate(locale, inv.issued_at) })}</p>
          </div>
        </header>
        <section className="grid gap-1 py-6 text-sm">
          <p className="text-muted-foreground">{t("invoice.billedTo")}</p>
          <p className="font-semibold">{inv.billed_name}</p>
          {inv.billed_email ? (
            <p>
              <span dir="ltr">{inv.billed_email}</span>
            </p>
          ) : null}
        </section>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-muted-foreground">
              <th scope="col" className="py-2 text-start font-medium">
                {t("invoice.item")}
              </th>
              <th scope="col" className="py-2 text-end font-medium">
                {t("invoice.amount")}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-b">
              <td className="py-3">{inv.description}</td>
              <td className="py-3 text-end tabular-nums">{dzd(inv.subtotal_dzd)}</td>
            </tr>
            {inv.discount_dzd > 0 ? (
              <tr className="border-b">
                <td className="py-3">{t("discount")}</td>
                <td className="py-3 text-end tabular-nums">−{dzd(inv.discount_dzd)}</td>
              </tr>
            ) : null}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" className="py-3 text-start text-base">
                {t("total")}
              </th>
              <td className="py-3 text-end text-base font-bold tabular-nums" data-testid="invoice-total">
                {dzd(inv.total_dzd)}
              </td>
            </tr>
          </tfoot>
        </table>
        {pay ? (
          <p className="mt-6 text-sm text-muted-foreground">
            {t("invoice.paidWith", { method: t(`methods.${pay.method as "cib"}`), date: pay.paid_at ? formatDate(locale, pay.paid_at) : "—" })}
          </p>
        ) : null}
        <p className="mt-2 text-xs text-muted-foreground">{t("invoice.footer")}</p>
      </article>
    </div>
  );
}
