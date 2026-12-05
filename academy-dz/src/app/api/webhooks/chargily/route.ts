import { NextResponse, type NextRequest } from "next/server";
import { chargilyConfig, parseWebhook, verifySignature } from "@/lib/chargily";
import { createAdminClient, hasAdminCredentials } from "@/lib/supabase/admin";

const MAX_BODY = 64 * 1024;

/**
 * Chargily calls this after a checkout is paid or fails. The signature (HMAC
 * of the raw body with our secret key) is checked before anything else; the
 * database then confirms idempotently and refuses amount mismatches.
 * Any non-2xx answer makes Chargily retry later.
 */
export async function POST(request: NextRequest) {
  const config = chargilyConfig();
  if (!config || !hasAdminCredentials()) return NextResponse.json({ error: "not configured" }, { status: 503 });

  const raw = await request.text();
  if (raw.length > MAX_BODY) return NextResponse.json({ error: "too large" }, { status: 413 });
  if (!verifySignature(raw, request.headers.get("signature"), config.secretKey)) {
    return NextResponse.json({ error: "invalid signature" }, { status: 403 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }
  const event = parseWebhook(payload);
  if (!event) return NextResponse.json({ error: "unknown event" }, { status: 400 });

  const db = createAdminClient();
  // Kept for auditing; a repeated delivery hits the unique index and is ignored.
  // Kept for auditing; a repeated delivery hits the unique index (23505) and is
  // still confirmed below, which is idempotent.
  const logged = await db.from("payment_events").insert({
    provider: "chargily",
    event_id: event.eventId,
    event_type: event.type,
    payment_id: event.paymentId,
    signature_valid: true,
    payload: payload as object,
  });
  if (logged.error && logged.error.code !== "23505") console.error("chargily webhook log", logged.error.code);

  if (event.success === null || !event.checkoutId) return NextResponse.json({ ok: true, ignored: true });
  if (event.success && event.amount === null) return NextResponse.json({ error: "missing amount" }, { status: 400 });

  const { error } = await db.rpc("confirm_provider_payment", {
    _provider: "chargily",
    _reference: event.checkoutId,
    _amount_dzd: event.amount ?? 0,
    _success: event.success,
  });
  if (error) {
    // Unknown checkout: nothing a retry could fix.
    if (error.code === "P0002") return NextResponse.json({ ok: true, unknown: true });
    console.error("chargily webhook", error.code, error.message);
    return NextResponse.json({ error: error.code === "22023" ? "rejected" : "error" }, { status: error.code === "22023" ? 422 : 500 });
  }
  return NextResponse.json({ ok: true });
}
