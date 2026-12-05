import "server-only";
/**
 * Chargily Pay (v2): online payment by CIB and Edahabia cards.
 * The secret key never leaves the server. Payments become "paid" only when a
 * webhook with a valid signature says so; the redirect back to the site
 * proves nothing on its own.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

/** Chargily refuses smaller amounts. */
export const CHARGILY_MIN_DZD = 50;

export interface ChargilyConfig {
  secretKey: string;
  baseUrl: string;
  live: boolean;
}

/** The configuration, or null when online payment is not set up. */
export function chargilyConfig(env: Record<string, string | undefined> = process.env): ChargilyConfig | null {
  const secretKey = env.CHARGILY_SECRET_KEY?.trim();
  if (!secretKey) return null;
  const live = secretKey.startsWith("live_");
  return { secretKey, live, baseUrl: live ? "https://pay.chargily.net/api/v2" : "https://pay.chargily.net/test/api/v2" };
}

/** HMAC-SHA256 of the raw body with the secret key, compared in constant time. */
export function verifySignature(rawBody: string, signature: string | null, secretKey: string): boolean {
  if (!signature || !/^[0-9a-f]{64}$/i.test(signature)) return false;
  const expected = createHmac("sha256", secretKey).update(rawBody, "utf8").digest();
  const given = Buffer.from(signature, "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export interface WebhookOutcome {
  eventId: string | null;
  type: string;
  /** The checkout id (our payments.provider_reference). */
  checkoutId: string | null;
  amount: number | null;
  /** true: paid; false: failed / cancelled / expired; null: nothing to do. */
  success: boolean | null;
  paymentId: string | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Reads a webhook event; returns null when the payload is not a Chargily event. */
export function parseWebhook(payload: unknown): WebhookOutcome | null {
  if (!payload || typeof payload !== "object") return null;
  const e = payload as Record<string, unknown>;
  if (typeof e.type !== "string") return null;
  const data = e.data && typeof e.data === "object" ? (e.data as Record<string, unknown>) : {};
  const meta = data.metadata && typeof data.metadata === "object" ? (data.metadata as Record<string, unknown>) : {};
  const type = e.type;
  const success = type === "checkout.paid" ? true : ["checkout.failed", "checkout.canceled", "checkout.expired"].includes(type) ? false : null;
  return {
    eventId: typeof e.id === "string" ? e.id : null,
    type,
    checkoutId: typeof data.id === "string" ? data.id : null,
    amount: typeof data.amount === "number" && Number.isInteger(data.amount) ? data.amount : null,
    success,
    paymentId: typeof meta.payment_id === "string" && UUID.test(meta.payment_id) ? meta.payment_id : null,
  };
}

export interface CheckoutRequest {
  amount: number;
  method: "cib" | "edahabia";
  paymentId: string;
  successUrl: string;
  failureUrl: string;
  webhookUrl: string;
  locale: string;
  description: string;
}

export function checkoutBody(r: CheckoutRequest) {
  return {
    amount: r.amount,
    currency: "dzd",
    payment_method: r.method,
    success_url: r.successUrl,
    failure_url: r.failureUrl,
    webhook_endpoint: r.webhookUrl,
    locale: ["ar", "fr", "en"].includes(r.locale) ? r.locale : "ar",
    description: r.description.slice(0, 200),
    metadata: { payment_id: r.paymentId },
  };
}

/** Creates a hosted checkout; returns its id and the page to send the payer to. */
export async function createCheckout(config: ChargilyConfig, r: CheckoutRequest, fetchImpl: typeof fetch = fetch): Promise<{ id: string; url: string }> {
  const res = await fetchImpl(`${config.baseUrl}/checkouts`, {
    method: "POST",
    headers: { Authorization: `Bearer ${config.secretKey}`, "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(checkoutBody(r)),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Chargily checkout failed (${res.status})`);
  const json = (await res.json()) as { id?: unknown; checkout_url?: unknown };
  if (typeof json.id !== "string" || typeof json.checkout_url !== "string" || !json.checkout_url.startsWith("https://")) {
    throw new Error("Chargily checkout: unexpected response");
  }
  return { id: json.id, url: json.checkout_url };
}
