import { describe, expect, it } from "vitest";
import { admin, createCourse, createUser, sql } from "./helpers";

async function createPlan(price = 1500, days = 30) {
  const [plan] = await sql<{ id: string }>(
    `insert into subscription_plans (code, name_ar, billing_interval, duration_days, price_dzd)
     values ('plan-' || substr(md5(random()::text),1,8), 'اشتراك شهري', 'month', $1, $2) returning id`,
    [days, price],
  );
  return plan.id;
}

describe("payment requests", () => {
  it("prices are computed by the database, not supplied by the client", async () => {
    const planId = await createPlan(1500);
    const s = await createUser(["student"]);
    const { data: paymentId, error } = await s.client.rpc("create_payment_request", {
      _purpose: "subscription",
      _method: "bank_transfer",
      _plan_id: planId,
    });
    expect(error).toBeNull();
    const { data: p } = await s.client.from("payments").select("amount_dzd,total_dzd,status,provider").eq("id", paymentId).single();
    expect(p).toEqual({ amount_dzd: 1500, total_dzd: 1500, status: "pending", provider: "manual" });
  });

  it("clients cannot insert payments or mark them as paid", async () => {
    const planId = await createPlan();
    const s = await createUser(["student"]);
    const ins = await s.client.from("payments").insert({
      user_id: s.id, purpose: "subscription", plan_id: planId, amount_dzd: 0, total_dzd: 0,
      method: "bank_transfer", provider: "manual", status: "paid", paid_at: new Date().toISOString(),
    });
    expect(ins.error).not.toBeNull();

    const { data: id } = await s.client.rpc("create_payment_request", { _purpose: "subscription", _method: "bank_transfer", _plan_id: planId });
    const upd = await s.client.from("payments").update({ status: "paid" }).eq("id", id);
    expect(upd.error).not.toBeNull();
    const selfVerify = await s.client.rpc("verify_payment", { _payment_id: id, _approve: true });
    expect(selfVerify.error?.code).toBe("42501");
    const webhook = await s.client.rpc("confirm_provider_payment", { _provider: "chargily", _reference: "x", _amount_dzd: 0, _success: true });
    expect(webhook.error).not.toBeNull();
  });

  it("discount codes are validated and applied once per user", async () => {
    const planId = await createPlan(2000);
    await sql(`insert into discount_codes (code, discount_type, value) values ('BAC2026', 'percent', 25) on conflict do nothing`);
    const s = await createUser(["student"]);
    const { data: preview } = await s.client.rpc("preview_price", { _purpose: "subscription", _plan_id: planId, _discount_code: "bac2026" });
    expect(preview![0]).toMatchObject({ amount_dzd: 2000, discount_dzd: 500, total_dzd: 1500 });

    const bad = await s.client.rpc("preview_price", { _purpose: "subscription", _plan_id: planId, _discount_code: "NOPE" });
    expect(bad.error?.message).toMatch(/Invalid or expired/);

    // Students cannot list discount codes.
    expect((await s.client.from("discount_codes").select("code")).data).toHaveLength(0);

    const { data: payId } = await s.client.rpc("create_payment_request", {
      _purpose: "subscription", _method: "bank_transfer", _plan_id: planId, _discount_code: "BAC2026",
    });
    const sa = await createUser(["super_admin"]);
    expect((await sa.client.rpc("verify_payment", { _payment_id: payId, _approve: true })).error).toBeNull();
    const again = await s.client.rpc("preview_price", { _purpose: "subscription", _plan_id: planId, _discount_code: "BAC2026" });
    expect(again.error?.message).toMatch(/already used/);
  });
});

describe("manual verification and fulfilment", () => {
  it("approving a transfer activates the subscription, issues an invoice and notifies the user", async () => {
    const planId = await createPlan(1000, 30);
    const s = await createUser(["student"]);
    const { data: payId } = await s.client.rpc("create_payment_request", { _purpose: "subscription", _method: "bank_transfer", _plan_id: planId });

    // Receipt must live in the payer's own folder.
    const wrong = await s.client.rpc("attach_payment_receipt", { _payment_id: payId, _receipt_path: "someone-else/receipt.jpg" });
    expect(wrong.error?.code).toBe("42501");
    const ok = await s.client.rpc("attach_payment_receipt", { _payment_id: payId, _receipt_path: `${s.id}/receipt.jpg` });
    expect(ok.error).toBeNull();

    const sa = await createUser(["super_admin"]);
    expect((await sa.client.rpc("verify_payment", { _payment_id: payId, _approve: true, _note: "ok" })).error).toBeNull();

    const { data: subs } = await s.client.from("subscriptions").select("status, plan_id");
    expect(subs).toEqual([{ status: "active", plan_id: planId }]);
    const { data: inv } = await s.client.from("invoices").select("invoice_number,total_dzd");
    expect(inv![0].invoice_number).toMatch(/^ADZ-\d{4}-\d{6}$/);
    expect(inv![0].total_dzd).toBe(1000);
    const { data: notes } = await s.client.from("notifications").select("kind").eq("kind", "payment");
    expect(notes!.length).toBeGreaterThan(0);

    // A payment can only be processed once.
    const twice = await sa.client.rpc("verify_payment", { _payment_id: payId, _approve: true });
    expect(twice.error?.message).toMatch(/already processed/);
  });

  it("renewals extend from the end of the current period", async () => {
    const planId = await createPlan(1000, 30);
    const s = await createUser(["student"]);
    const sa = await createUser(["super_admin"]);
    for (let i = 0; i < 2; i++) {
      const { data: payId } = await s.client.rpc("create_payment_request", { _purpose: "subscription", _method: "bank_transfer", _plan_id: planId });
      await sa.client.rpc("verify_payment", { _payment_id: payId, _approve: true });
    }
    const rows = await sql<{ starts_at: Date; ends_at: Date }>(
      `select starts_at, ends_at from subscriptions where user_id = $1 order by starts_at`,
      [s.id],
    );
    expect(rows).toHaveLength(2);
    expect(rows[1].starts_at.getTime()).toBe(rows[0].ends_at.getTime());
  });

  it("buying a course enrolls the student", async () => {
    const t = await createUser(["teacher"]);
    const courseId = await createCourse(t.id, { access: "premium", price: 3000 });
    const s = await createUser(["student"]);
    const { data: payId, error } = await s.client.rpc("create_payment_request", { _purpose: "course", _method: "bank_transfer", _course_id: courseId });
    expect(error).toBeNull();
    const sa = await createUser(["super_admin"]);
    await sa.client.rpc("verify_payment", { _payment_id: payId, _approve: true });
    expect((await s.client.rpc("can_access_course", { _course_id: courseId })).data).toBe(true);
  });
});

describe("provider webhooks (server-only)", () => {
  it("confirms idempotently and rejects amount mismatches", async () => {
    const planId = await createPlan(2500);
    const s = await createUser(["student"]);
    const { data: payId } = await s.client.rpc("create_payment_request", { _purpose: "subscription", _method: "edahabia", _plan_id: planId });
    await admin.rpc("set_payment_provider_reference", { _payment_id: payId, _reference: `chk_${payId}` });

    const mismatch = await admin.rpc("confirm_provider_payment", { _provider: "chargily", _reference: `chk_${payId}`, _amount_dzd: 1, _success: true });
    expect(mismatch.error?.message).toMatch(/Amount mismatch/);

    const ok = await admin.rpc("confirm_provider_payment", { _provider: "chargily", _reference: `chk_${payId}`, _amount_dzd: 2500, _success: true });
    expect(ok.error).toBeNull();
    const repeat = await admin.rpc("confirm_provider_payment", { _provider: "chargily", _reference: `chk_${payId}`, _amount_dzd: 2500, _success: true });
    expect(repeat.error).toBeNull();
    const subs = await sql(`select 1 from subscriptions where payment_id = $1`, [payId]);
    expect(subs).toHaveLength(1);
  });
});
