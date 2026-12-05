"use server";

import { refresh, updateTag } from "next/cache";
import { z } from "zod";
import { getStaff } from "@/lib/auth/session";
import { createClient } from "@/lib/supabase/server";
import { discountSchema, planSchema, planScope, type DiscountInput, type PlanInput } from "./schemas";

export type AdminBillingResult = { ok: true } | { ok: false; error: "denied" | "invalid" | "duplicate" | "in_use" | "processed" | "error"; field?: string; message?: string };

const uuid = z.uuid();
const note = z.string().trim().max(1000);

function invalid(error: z.ZodError): AdminBillingResult {
  const issue = error.issues[0];
  return { ok: false, error: "invalid", field: String(issue?.path[0] ?? ""), message: issue?.message };
}

function dbError(error: { code?: string; message?: string }): AdminBillingResult {
  if (error.code === "42501") return { ok: false, error: "denied" };
  if (error.code === "23505") return { ok: false, error: "duplicate", field: "code" };
  if (error.code === "23503") return { ok: false, error: "in_use" };
  if (/already processed|not active/i.test(error.message ?? "")) return { ok: false, error: "processed" };
  return { ok: false, error: "error" };
}

/** Approve or reject a bank transfer. The database grants access and issues the invoice. */
export async function verifyPaymentAction(paymentId: string, approve: boolean, reviewNote: string): Promise<AdminBillingResult> {
  if (!(await getStaff("payments.verify"))) return { ok: false, error: "denied" };
  const n = note.safeParse(reviewNote ?? "");
  if (!uuid.safeParse(paymentId).success || !n.success) return { ok: false, error: "invalid" };
  if (!approve && n.data.length < 3) return { ok: false, error: "invalid", field: "note" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("verify_payment", { _payment_id: paymentId, _approve: approve, _note: n.data || undefined });
  if (error) return dbError(error);
  refresh();
  return { ok: true };
}

export async function savePlanAction(input: PlanInput): Promise<AdminBillingResult> {
  if (!(await getStaff("billing.manage"))) return { ok: false, error: "denied" };
  const parsed = planSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const p = parsed.data;
  const row = {
    code: p.code,
    name_ar: p.nameAr,
    name_fr: p.nameFr || null,
    name_en: p.nameEn || null,
    description_ar: p.descriptionAr || null,
    description_fr: p.descriptionFr || null,
    description_en: p.descriptionEn || null,
    billing_interval: p.billingInterval,
    duration_days: p.durationDays,
    price_dzd: p.priceDzd,
    sort_order: p.sortOrder,
    is_active: p.isActive,
    ...planScope(p.scope),
  };
  const supabase = await createClient();
  const { error } = p.id ? await supabase.from("subscription_plans").update(row).eq("id", p.id) : await supabase.from("subscription_plans").insert(row);
  if (error) return dbError(error);
  updateTag("plans");
  refresh();
  return { ok: true };
}

export async function setPlanActiveAction(id: string, active: boolean): Promise<AdminBillingResult> {
  if (!(await getStaff("billing.manage"))) return { ok: false, error: "denied" };
  if (!uuid.safeParse(id).success) return { ok: false, error: "invalid" };
  const supabase = await createClient();
  const { error } = await supabase.from("subscription_plans").update({ is_active: active }).eq("id", id);
  if (error) return dbError(error);
  updateTag("plans");
  refresh();
  return { ok: true };
}

/** Only plans that were never bought can be deleted; others are deactivated. */
export async function deletePlanAction(id: string): Promise<AdminBillingResult> {
  if (!(await getStaff("billing.manage"))) return { ok: false, error: "denied" };
  if (!uuid.safeParse(id).success) return { ok: false, error: "invalid" };
  const supabase = await createClient();
  const { error } = await supabase.from("subscription_plans").delete().eq("id", id);
  if (error) return dbError(error);
  updateTag("plans");
  refresh();
  return { ok: true };
}

export async function createDiscountAction(input: DiscountInput): Promise<AdminBillingResult> {
  if (!(await getStaff("billing.manage"))) return { ok: false, error: "denied" };
  const parsed = discountSchema.safeParse(input);
  if (!parsed.success) return invalid(parsed.error);
  const d = parsed.data;
  const supabase = await createClient();
  const { error } = await supabase.from("discount_codes").insert({
    code: d.code,
    description: d.description || null,
    discount_type: d.discountType,
    value: d.value,
    applies_to: d.appliesTo,
    plan_id: d.planId || null,
    max_redemptions: d.maxRedemptions,
    per_user_limit: d.perUserLimit,
    valid_from: d.validFrom,
    valid_until: d.validUntil,
  });
  if (error) return dbError(error);
  refresh();
  return { ok: true };
}

export async function setDiscountActiveAction(id: string, active: boolean): Promise<AdminBillingResult> {
  if (!(await getStaff("billing.manage"))) return { ok: false, error: "denied" };
  if (!uuid.safeParse(id).success) return { ok: false, error: "invalid" };
  const supabase = await createClient();
  const { error } = await supabase.from("discount_codes").update({ is_active: active }).eq("id", id);
  if (error) return dbError(error);
  refresh();
  return { ok: true };
}

export async function deleteDiscountAction(id: string): Promise<AdminBillingResult> {
  if (!(await getStaff("billing.manage"))) return { ok: false, error: "denied" };
  if (!uuid.safeParse(id).success) return { ok: false, error: "invalid" };
  const supabase = await createClient();
  const { error } = await supabase.from("discount_codes").delete().eq("id", id);
  if (error) return dbError(error);
  refresh();
  return { ok: true };
}

export async function grantSubscriptionAction(userId: string, planId: string, days: number | null): Promise<AdminBillingResult> {
  if (!(await getStaff("billing.manage"))) return { ok: false, error: "denied" };
  if (!uuid.safeParse(userId).success || !uuid.safeParse(planId).success) return { ok: false, error: "invalid" };
  if (days !== null && (!Number.isInteger(days) || days < 1 || days > 400)) return { ok: false, error: "invalid", field: "days" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("grant_subscription", { _user_id: userId, _plan_id: planId, _days: days ?? undefined });
  if (error) return dbError(error);
  refresh();
  return { ok: true };
}

export async function revokeSubscriptionAction(subscriptionId: string): Promise<AdminBillingResult> {
  if (!(await getStaff("billing.manage"))) return { ok: false, error: "denied" };
  if (!uuid.safeParse(subscriptionId).success) return { ok: false, error: "invalid" };
  const supabase = await createClient();
  const { error } = await supabase.rpc("revoke_subscription", { _subscription_id: subscriptionId });
  if (error) return dbError(error);
  refresh();
  return { ok: true };
}
