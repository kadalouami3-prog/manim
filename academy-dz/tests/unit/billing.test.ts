import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { discountSchema, planSchema, planScope, purchaseSchema, receiptPath, subscriptionState } from "@/features/billing/schemas";
import { chargilyConfig, checkoutBody, createCheckout, parseWebhook, verifySignature } from "@/lib/chargily";

const KEY = "test_sk_abcdefghijklmnopqrstuvwxyz";
const sign = (body: string, key = KEY) => createHmac("sha256", key).update(body).digest("hex");

describe("chargily configuration", () => {
  it("is off without a key and picks the mode from the key", () => {
    expect(chargilyConfig({})).toBeNull();
    expect(chargilyConfig({ CHARGILY_SECRET_KEY: "  " })).toBeNull();
    expect(chargilyConfig({ CHARGILY_SECRET_KEY: KEY })).toMatchObject({ live: false, baseUrl: "https://pay.chargily.net/test/api/v2" });
    expect(chargilyConfig({ CHARGILY_SECRET_KEY: "live_sk_x" })).toMatchObject({ live: true, baseUrl: "https://pay.chargily.net/api/v2" });
  });
});

describe("webhook signature", () => {
  const body = JSON.stringify({ id: "evt_1", type: "checkout.paid", data: { id: "chk_1", amount: 1500 } });

  it("accepts only the HMAC of the exact body with our key", () => {
    expect(verifySignature(body, sign(body), KEY)).toBe(true);
    expect(verifySignature(body, sign(body).toUpperCase(), KEY)).toBe(true);
    expect(verifySignature(body + " ", sign(body), KEY)).toBe(false);
    expect(verifySignature(body, sign(body, "test_sk_other"), KEY)).toBe(false);
    expect(verifySignature(body, null, KEY)).toBe(false);
    expect(verifySignature(body, "abc", KEY)).toBe(false);
    expect(verifySignature(body, "z".repeat(64), KEY)).toBe(false);
  });
});

describe("webhook events", () => {
  it("maps checkout events to outcomes", () => {
    const pid = "0f1e2d3c-4b5a-4978-8a9b-0c1d2e3f4a5b";
    expect(parseWebhook({ id: "evt_1", type: "checkout.paid", data: { id: "chk_1", amount: 1500, metadata: { payment_id: pid } } })).toEqual({
      eventId: "evt_1",
      type: "checkout.paid",
      checkoutId: "chk_1",
      amount: 1500,
      success: true,
      paymentId: pid,
    });
    expect(parseWebhook({ id: "e", type: "checkout.failed", data: { id: "chk_2" } })).toMatchObject({ success: false, amount: null });
    expect(parseWebhook({ id: "e", type: "checkout.canceled", data: { id: "chk_2" } })).toMatchObject({ success: false });
    expect(parseWebhook({ id: "e", type: "customer.created", data: {} })).toMatchObject({ success: null, checkoutId: null });
    expect(parseWebhook({ type: "checkout.paid", data: { id: "c", amount: 10.5, metadata: { payment_id: "x" } } })).toMatchObject({ amount: null, paymentId: null, eventId: null });
    expect(parseWebhook(null)).toBeNull();
    expect(parseWebhook({ data: {} })).toBeNull();
  });
});

describe("checkout creation", () => {
  const request = {
    amount: 1500,
    method: "edahabia" as const,
    paymentId: "pay-1",
    successUrl: "https://a.dz/ok",
    failureUrl: "https://a.dz/ko",
    webhookUrl: "https://a.dz/api/webhooks/chargily",
    locale: "de",
    description: "x".repeat(300),
  };

  it("sends the amount in dinars with our payment id", () => {
    const body = checkoutBody(request);
    expect(body).toMatchObject({ amount: 1500, currency: "dzd", payment_method: "edahabia", locale: "ar", metadata: { payment_id: "pay-1" } });
    expect(body.description).toHaveLength(200);
  });

  it("returns the hosted page and rejects odd answers", async () => {
    const config = chargilyConfig({ CHARGILY_SECRET_KEY: KEY })!;
    const ok = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: "chk_9", checkout_url: "https://pay.chargily.net/test/checkouts/chk_9/pay" })));
    await expect(createCheckout(config, request, ok)).resolves.toEqual({ id: "chk_9", url: "https://pay.chargily.net/test/checkouts/chk_9/pay" });
    const [url, init] = ok.mock.calls[0];
    expect(url).toBe("https://pay.chargily.net/test/api/v2/checkouts");
    expect(init.headers.Authorization).toBe(`Bearer ${KEY}`);

    const http = vi.fn().mockResolvedValue(new Response("nope", { status: 422 }));
    await expect(createCheckout(config, request, http)).rejects.toThrow(/422/);
    const weird = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: "x", checkout_url: "javascript:alert(1)" })));
    await expect(createCheckout(config, request, weird)).rejects.toThrow(/unexpected/);
  });
});

describe("billing schemas", () => {
  const uuid = "0f1e2d3c-4b5a-4978-8a9b-0c1d2e3f4a5b";

  it("a purchase names the item that matches its purpose", () => {
    expect(purchaseSchema.safeParse({ purpose: "subscription", planId: uuid }).success).toBe(true);
    expect(purchaseSchema.safeParse({ purpose: "subscription", courseId: uuid }).success).toBe(false);
    expect(purchaseSchema.safeParse({ purpose: "course", courseId: "nope" }).success).toBe(false);
  });

  it("validates plans and maps their scope", () => {
    const base = { code: "Bac-Month", nameAr: "شهري", billingInterval: "month", durationDays: 30, priceDzd: 1500, scope: "all" };
    expect(planSchema.parse(base).code).toBe("bac-month");
    expect(planSchema.safeParse({ ...base, code: "a b" }).success).toBe(false);
    expect(planSchema.safeParse({ ...base, priceDzd: -1 }).success).toBe(false);
    expect(planSchema.safeParse({ ...base, scope: "level:drop table" }).success).toBe(false);
    expect(planScope("cycle:secondary")).toEqual({ cycle: "secondary", level_id: null });
    expect(planScope(`level:${uuid}`)).toEqual({ cycle: null, level_id: uuid });
    expect(planScope("all")).toEqual({ cycle: null, level_id: null });
  });

  it("validates discount codes", () => {
    const base = { code: "bac2026", discountType: "percent", value: 20, appliesTo: "all", validFrom: "", validUntil: "" };
    expect(discountSchema.parse(base).code).toBe("BAC2026");
    expect(discountSchema.safeParse({ ...base, value: 120 }).error?.issues[0].message).toBe("percent");
    expect(discountSchema.safeParse({ ...base, discountType: "fixed", value: 120 }).success).toBe(true);
    expect(discountSchema.safeParse({ ...base, validFrom: "2026-12-10T00:00", validUntil: "2026-12-01T00:00" }).error?.issues[0].message).toBe("order");
    expect(discountSchema.safeParse({ ...base, appliesTo: "course", planId: uuid }).success).toBe(false);
  });

  it("builds receipt paths inside the payer's folder", () => {
    expect(receiptPath("u1", "p1", "وصل.JPG", 42)).toBe("u1/p1-42.jpg");
    expect(receiptPath("u1", "p1", "../../etc/passwd", 1)).toBe("u1/p1-1.etcpa");
    expect(receiptPath("u1", "p1", "noext", 1)).toBe("u1/p1-1.noext");
  });

  it("derives the subscription state from its dates", () => {
    const now = Date.parse("2026-12-05T12:00:00Z");
    expect(subscriptionState({ status: "active", starts_at: "2026-12-01T00:00:00Z", ends_at: "2026-12-31T00:00:00Z" }, now)).toBe("active");
    expect(subscriptionState({ status: "active", starts_at: "2026-12-31T00:00:00Z", ends_at: "2027-01-30T00:00:00Z" }, now)).toBe("upcoming");
    expect(subscriptionState({ status: "active", starts_at: "2026-11-01T00:00:00Z", ends_at: "2026-12-01T00:00:00Z" }, now)).toBe("expired");
    expect(subscriptionState({ status: "cancelled", starts_at: "2026-12-01T00:00:00Z", ends_at: "2026-12-31T00:00:00Z" }, now)).toBe("cancelled");
  });
});
