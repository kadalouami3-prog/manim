"use server";

import { getLocale } from "next-intl/server";
import { refresh } from "next/cache";
import { z } from "zod";
import { getViewer } from "@/lib/auth/session";
import { chargilyConfig, CHARGILY_MIN_DZD, createCheckout } from "@/lib/chargily";
import { siteUrl } from "@/lib/env";
import { createAdminClient, hasAdminCredentials } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { checkoutSchema, purchaseSchema, type CheckoutInput, type PurchaseInput } from "./schemas";

export type BillingError =
  | "auth"
  | "invalid"
  | "unavailable"
  | "code_invalid"
  | "code_used"
  | "code_exhausted"
  | "rate_limited"
  | "online_unavailable"
  | "online_minimum"
  | "provider"
  | "error";

export type PriceResult = { ok: true; amount: number; discount: number; total: number } | { ok: false; error: BillingError };

/** Translates a database refusal into something the student can act on. */
function billingError(error: { code?: string; message?: string }): BillingError {
  const m = error.message ?? "";
  if (error.code === "42501") return "auth";
  if (error.code === "54000") return "rate_limited";
  if (/already used/i.test(m)) return "code_used";
  if (/fully redeemed/i.test(m)) return "code_exhausted";
  if (/discount code/i.test(m)) return "code_invalid";
  if (error.code === "P0002") return "unavailable";
  return "error";
}

/** Price as the database computes it (the client never sends an amount). */
export async function previewPriceAction(input: PurchaseInput): Promise<PriceResult> {
  const viewer = await getViewer();
  if (!viewer || viewer.status !== "active") return { ok: false, error: "auth" };
  const parsed = purchaseSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const p = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("preview_price", {
    _purpose: p.purpose,
    _plan_id: p.purpose === "subscription" ? p.planId : undefined,
    _course_id: p.purpose === "course" ? p.courseId : undefined,
    _discount_code: p.discountCode || undefined,
  });
  const row = (data as { amount_dzd: number; discount_dzd: number; total_dzd: number }[] | null)?.[0];
  if (error || !row) return { ok: false, error: error ? billingError(error) : "unavailable" };
  return { ok: true, amount: row.amount_dzd, discount: row.discount_dzd, total: row.total_dzd };
}

export type CheckoutResult = { ok: true; paymentId: string; redirectUrl: string | null } | { ok: false; error: BillingError };

/**
 * Creates the payment request. A bank transfer continues on the payment page
 * (instructions + receipt); a card payment is sent to Chargily's hosted page.
 */
export async function startCheckoutAction(input: CheckoutInput): Promise<CheckoutResult> {
  const viewer = await getViewer();
  if (!viewer || viewer.status !== "active") return { ok: false, error: "auth" };
  const parsed = checkoutSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const p = parsed.data;
  const online = p.method !== "bank_transfer";
  const config = chargilyConfig();
  if (online && (!config || !hasAdminCredentials())) return { ok: false, error: "online_unavailable" };

  const supabase = await createClient();
  if (online) {
    const price = await previewPriceAction(p);
    if (!price.ok) return price;
    if (price.total < CHARGILY_MIN_DZD) return { ok: false, error: "online_minimum" };
  }

  const { data: paymentId, error } = await supabase.rpc("create_payment_request", {
    _purpose: p.purpose,
    _method: p.method,
    _plan_id: p.purpose === "subscription" ? p.planId : undefined,
    _course_id: p.purpose === "course" ? p.courseId : undefined,
    _discount_code: p.discountCode || undefined,
  });
  if (error || typeof paymentId !== "string") return { ok: false, error: error ? billingError(error) : "error" };
  if (!online) {
    refresh();
    return { ok: true, paymentId, redirectUrl: null };
  }

  const { data: payment } = await supabase.from("payments").select("total_dzd").eq("id", paymentId).single();
  const locale = await getLocale();
  const prefix = locale === "ar" ? "" : `/${locale}`;
  const back = `${siteUrl()}${prefix}/dashboard/billing/payments/${paymentId}`;
  try {
    const checkout = await createCheckout(config!, {
      amount: payment!.total_dzd,
      method: p.method as "cib" | "edahabia",
      paymentId,
      successUrl: `${back}?return=success`,
      failureUrl: `${back}?return=failure`,
      webhookUrl: `${siteUrl()}/api/webhooks/chargily`,
      locale,
      description: `ACADEMY DZ ${paymentId.slice(0, 8)}`,
    });
    const { error: refError } = await createAdminClient().rpc("set_payment_provider_reference", { _payment_id: paymentId, _reference: checkout.id });
    if (refError) throw new Error(refError.message);
    return { ok: true, paymentId, redirectUrl: checkout.url };
  } catch (e) {
    console.error("checkout", e instanceof Error ? e.message : e);
    // No checkout reference yet: the request can simply be cancelled.
    await supabase.rpc("cancel_payment", { _payment_id: paymentId });
    return { ok: false, error: "provider" };
  }
}

const uuid = z.uuid();
export type SimpleResult = { ok: true } | { ok: false; error: BillingError };

export async function attachReceiptAction(paymentId: string, path: string, note: string): Promise<SimpleResult> {
  const viewer = await getViewer();
  if (!viewer || viewer.status !== "active") return { ok: false, error: "auth" };
  if (!uuid.safeParse(paymentId).success || typeof path !== "string" || path.length > 500) return { ok: false, error: "invalid" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("attach_payment_receipt", {
    _payment_id: paymentId,
    _receipt_path: path,
    _payer_note: typeof note === "string" ? note.slice(0, 1000) : "",
  });
  if (error) return { ok: false, error: billingError(error) };
  refresh();
  return { ok: true };
}

export async function cancelPaymentAction(paymentId: string): Promise<SimpleResult> {
  const viewer = await getViewer();
  if (!viewer || viewer.status !== "active") return { ok: false, error: "auth" };
  if (!uuid.safeParse(paymentId).success) return { ok: false, error: "invalid" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("cancel_payment", { _payment_id: paymentId });
  if (error) return { ok: false, error: billingError(error) };
  refresh();
  return { ok: true };
}
