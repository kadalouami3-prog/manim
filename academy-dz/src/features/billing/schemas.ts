import { z } from "zod";
import { optionalDateTime } from "@/features/assessments/schemas";

export const BILLING_INTERVALS = ["month", "quarter", "year"] as const;
export const PAYMENT_METHODS = ["bank_transfer", "cib", "edahabia"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_STATUSES = ["pending", "awaiting_verification", "paid", "failed", "cancelled", "refunded"] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

const code = z.string().trim().max(32);

/** What the student wants to buy: a plan or a premium course. */
export const purchaseSchema = z
  .object({
    purpose: z.enum(["subscription", "course"]),
    planId: z.union([z.literal(""), z.uuid()]).default(""),
    courseId: z.union([z.literal(""), z.uuid()]).default(""),
    discountCode: code.default(""),
  })
  .refine((p) => (p.purpose === "subscription" ? Boolean(p.planId) : Boolean(p.courseId)), { message: "item" });
export type PurchaseInput = z.input<typeof purchaseSchema>;

export const checkoutSchema = z.intersection(purchaseSchema, z.object({ method: z.enum(PAYMENT_METHODS) }));
export type CheckoutInput = z.input<typeof checkoutSchema>;

const optionalText = (max: number) => z.string().trim().max(max).default("");

export const planSchema = z.object({
  id: z.union([z.literal(""), z.uuid()]).default(""),
  code: z.string().trim().toLowerCase().regex(/^[a-z0-9_-]{2,40}$/, "code"),
  nameAr: z.string().trim().min(2).max(120),
  nameFr: optionalText(120),
  nameEn: optionalText(120),
  descriptionAr: optionalText(2000),
  descriptionFr: optionalText(2000),
  descriptionEn: optionalText(2000),
  billingInterval: z.enum(BILLING_INTERVALS),
  durationDays: z.number().int().min(1).max(400),
  priceDzd: z.number().int().min(0).max(1_000_000),
  scope: z.string().regex(/^(all|cycle:(middle|secondary)|level:[0-9a-f-]{36})$/),
  sortOrder: z.number().int().min(-1000).max(1000).default(0),
  isActive: z.boolean().default(true),
});
export type PlanInput = z.input<typeof planSchema>;

export function planScope(scope: string): { cycle: "middle" | "secondary" | null; level_id: string | null } {
  if (scope.startsWith("cycle:")) return { cycle: scope.slice(6) as "middle" | "secondary", level_id: null };
  if (scope.startsWith("level:")) return { cycle: null, level_id: scope.slice(6) };
  return { cycle: null, level_id: null };
}

export const discountSchema = z
  .object({
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,32}$/, "code"),
    description: optionalText(500),
    discountType: z.enum(["percent", "fixed"]),
    value: z.number().int().min(1).max(1_000_000),
    appliesTo: z.enum(["all", "subscription", "course"]),
    planId: z.union([z.literal(""), z.uuid()]).default(""),
    maxRedemptions: z.number().int().min(1).max(1_000_000).nullable().default(null),
    perUserLimit: z.number().int().min(1).max(100).default(1),
    validFrom: optionalDateTime,
    validUntil: optionalDateTime,
  })
  .superRefine((d, ctx) => {
    if (d.discountType === "percent" && d.value > 100) ctx.addIssue({ code: "custom", path: ["value"], message: "percent" });
    if (d.validFrom && d.validUntil && d.validUntil <= d.validFrom) ctx.addIssue({ code: "custom", path: ["validUntil"], message: "order" });
    if (d.planId && d.appliesTo === "course") ctx.addIssue({ code: "custom", path: ["planId"], message: "invalid" });
  });
export type DiscountInput = z.input<typeof discountSchema>;

/** Receipts: images or PDF, 10 MB at most (the storage bucket enforces the same). */
export const RECEIPT_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"] as const;
export const RECEIPT_MAX_BYTES = 10 * 1024 * 1024;

export function receiptPath(userId: string, paymentId: string, fileName: string, now: number): string {
  const ext = (fileName.split(".").pop() ?? "").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "bin";
  return `${userId}/${paymentId}-${now}.${ext}`;
}

/** The status a student sees for a subscription row. */
export function subscriptionState(s: { status: string; starts_at: string; ends_at: string }, now: number): "active" | "upcoming" | "expired" | "cancelled" {
  if (s.status === "cancelled") return "cancelled";
  if (s.status !== "active" || new Date(s.ends_at).getTime() <= now) return "expired";
  return new Date(s.starts_at).getTime() > now ? "upcoming" : "active";
}
