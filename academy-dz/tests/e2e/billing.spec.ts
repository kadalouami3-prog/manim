import { createHmac } from "node:crypto";
import { expect, test } from "@playwright/test";
import { admin, createAccount, login } from "./helpers";

const CHARGILY_KEY = process.env.CHARGILY_SECRET_KEY ?? "test_sk_e2e_local_only_0000000000";
const PNG = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4b90000000049454e44ae426082", "hex");

test.describe("phase 7: plans, checkout, verification, invoices", () => {
  test.describe.configure({ mode: "serial" });
  test.setTimeout(120_000);

  const suffix = Date.now().toString(36);
  const planName = `اشتراك البكالوريا ${suffix}`;
  const planCode = `e2e-${suffix}`;
  const discount = `E2E${suffix.toUpperCase()}`;
  let boss: { id: string; email: string };
  let student: { id: string; email: string };
  let paymentId = "";

  test.beforeAll(async () => {
    boss = await createAccount(["super_admin"], "المشرفة أمينة");
    student = await createAccount(["student"], `التلميذة ريم ${suffix}`);
  });

  test.afterAll(async () => {
    await admin.from("subscription_plans").update({ is_active: false }).eq("code", planCode);
    await admin.from("discount_codes").update({ is_active: false }).eq("code", discount);
  });

  test("an administrator creates a plan and a discount code", async ({ page }) => {
    await login(page, boss.email);
    await page.goto("/dashboard/admin/plans");
    const form = page.getByRole("region", { name: "خطة جديدة" });
    await form.getByLabel("الاسم (بالعربية)", { exact: true }).fill(planName);
    await form.getByLabel("الرمز").fill(planCode);
    await form.getByLabel("الدورية").selectOption({ label: "فصلي" });
    await expect(form.getByLabel("المدة (أيام)")).toHaveValue("90");
    await form.getByLabel("السعر (د.ج)").fill("2000");
    await form.getByRole("button", { name: "إنشاء الخطة" }).click();
    await expect(page.getByText("تم إنشاء الخطة.")).toBeVisible();
    await expect(page.getByRole("listitem").filter({ hasText: planName }).getByText("ظاهرة", { exact: true })).toBeVisible();

    await page.goto("/dashboard/admin/discounts");
    await page.getByLabel("الرمز").first().fill(discount.toLowerCase());
    await page.getByLabel("النسبة (%)").fill("25");
    await page.getByLabel("ينطبق على").selectOption({ label: "الاشتراكات" });
    await page.getByRole("button", { name: "إنشاء الرمز" }).click();
    await expect(page.getByText("تم إنشاء الرمز.")).toBeVisible();
    await expect(page.getByRole("listitem").filter({ hasText: discount }).getByText("صالح", { exact: true })).toBeVisible();

    // The plan is on the public pricing section.
    await page.goto("/#pricing");
    await expect(page.getByRole("heading", { name: planName })).toBeVisible();
  });

  test("a student subscribes by transfer with a discount and uploads the receipt", async ({ page }) => {
    await login(page, student.email);
    await page.goto("/dashboard/billing");
    await expect(page.getByText("ليس لديك اشتراك نشط")).toBeVisible();
    await page.getByRole("listitem").filter({ hasText: planName }).getByRole("link", { name: "اشترك" }).click();
    await expect(page.getByTestId("checkout-item")).toHaveText(planName);

    await page.getByLabel("رمز التخفيض").fill("NOPE-CODE");
    await page.getByRole("button", { name: "تطبيق" }).click();
    await expect(page.getByText("رمز التخفيض غير صالح أو منتهٍ.")).toBeVisible();
    await page.getByLabel("رمز التخفيض").fill(discount);
    await page.getByRole("button", { name: "تطبيق" }).click();
    await expect(page.getByTestId("checkout-total")).toHaveText(/1[.,\s  ]?500/);

    // Card payment: the provider cannot be reached with a fake key, nothing is left pending.
    await page.getByLabel(/بطاقة الذهبية/).check();
    await page.getByRole("button", { name: /^ادفع/ }).click();
    await expect(page.getByText(/تعذر الاتصال بخدمة الدفع/)).toBeVisible({ timeout: 30_000 });
    const { data: tries } = await admin.from("payments").select("status").eq("user_id", student.id).eq("method", "edahabia");
    expect(tries).toEqual([{ status: "cancelled" }]);

    await page.getByLabel(/تحويل \(CCP/).check();
    await page.getByRole("button", { name: "متابعة بالتحويل" }).click();
    await expect(page).toHaveURL(/\/dashboard\/billing\/payments\/[0-9a-f-]{36}$/);
    paymentId = page.url().split("/").pop()!;
    await expect(page.getByRole("heading", { name: "الدفع بالتحويل" })).toBeVisible();

    await page.getByRole("button", { name: "إرسال الوصل" }).click();
    await expect(page.getByText("اختر ملف الوصل.")).toBeVisible();
    await page.getByLabel("صورة وصل التحويل").setInputFiles({ name: "recu.png", mimeType: "image/png", buffer: PNG });
    await page.getByLabel(/ملاحظة للإدارة/).fill("CCP 0021 رقم العملية 778");
    await page.getByRole("button", { name: "إرسال الوصل" }).click();
    await expect(page.getByText("وصلنا الوصل وهو قيد التحقق", { exact: false })).toBeVisible();
    await expect(page.getByText("قيد التحقق", { exact: true }).first()).toBeVisible();
    const { data: pay } = await admin.from("payments").select("status, total_dzd, discount_dzd, receipt_path").eq("id", paymentId).single();
    expect(pay).toMatchObject({ status: "awaiting_verification", total_dzd: 1500, discount_dzd: 500 });
    expect(pay!.receipt_path).toMatch(new RegExp(`^${student.id}/${paymentId}-\\d+\\.png$`));
  });

  test("the administrator checks the receipt and approves the transfer", async ({ page, context }) => {
    await login(page, boss.email);
    await page.goto("/dashboard/admin/payments");
    const row = page.getByTestId("payment-row").filter({ hasText: `التلميذة ريم ${suffix}` });
    await expect(row).toContainText(planName);
    await expect(row).toContainText("CCP 0021");

    // The receipt opens through a short-lived signed URL.
    const [receipt] = await Promise.all([context.waitForEvent("page"), row.getByRole("link", { name: "عرض الوصل" }).click()]);
    await receipt.waitForLoadState();
    expect(receipt.url()).toMatch(/payment-receipts\/.*token=/);
    await receipt.close();

    page.once("dialog", (d) => d.accept());
    await row.getByRole("button", { name: /^تأكيد الدفع/ }).click();
    await expect(page.getByText("تم تأكيد الدفع وتفعيل الوصول.")).toBeVisible();
    await expect(page.getByTestId("payment-row").filter({ hasText: `التلميذة ريم ${suffix}` })).toHaveCount(0);
    await page.getByRole("link", { name: "مدفوعة" }).click();
    await expect(page.getByTestId("payment-row").filter({ hasText: `التلميذة ريم ${suffix}` }).getByText("مدفوع", { exact: true })).toBeVisible();
  });

  test("the student has an active subscription, an invoice and access to included courses", async ({ page }) => {
    const teacher = await createAccount(["teacher"], "الأستاذ كريم");
    const { data: level } = await admin.from("levels").select("id").eq("code", "3AS").single();
    const { data: subject } = await admin.from("subjects").select("id").eq("code", "math").single();
    const base = { teacher_id: teacher.id, level_id: level!.id, subject_id: subject!.id, status: "published", access_type: "premium" };
    const { data: courses, error } = await admin
      .from("courses")
      .insert([
        { ...base, title: `دورة مشمولة ${suffix}`, included_in_subscription: true, price_dzd: 3000 },
        { ...base, title: `دورة للبيع ${suffix}`, included_in_subscription: false, price_dzd: 2500 },
      ])
      .select("id, title");
    if (error) throw error;
    const included = courses!.find((c) => c.title.startsWith("دورة مشمولة"))!;
    const forSale = courses!.find((c) => c.title.startsWith("دورة للبيع"))!;

    await login(page, student.email);
    await page.goto("/dashboard/billing");
    const current = page.getByRole("region", { name: "اشتراكي" });
    await expect(current.getByText(planName)).toBeVisible();
    await expect(current.getByText("نشط", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: "الفاتورة" }).first().click();
    await expect(page.getByRole("heading", { name: "فاتورة", level: 1 })).toBeVisible();
    await expect(page.getByText(/^ADZ-\d{4}-\d{6}$/)).toBeVisible();
    await expect(page.getByTestId("invoice-total")).toHaveText(/1[.,\s  ]?500/);

    await page.goto(`/courses/${included.id}`);
    await expect(page.getByTestId("course-price")).toHaveCount(0);
    await expect(page.getByText("دورة مدفوعة", { exact: true })).toHaveCount(0);

    await page.goto(`/courses/${forSale.id}`);
    await expect(page.getByTestId("course-price")).toHaveText(/2[.,\s  ]?500/);
    await page.getByRole("link", { name: "اشترِ الدورة" }).click();
    await expect(page.getByTestId("checkout-item")).toHaveText(forSale.title);
  });

  test("the Chargily webhook only trusts signed events and settles once", async ({ request }) => {
    const { data: plan } = await admin.from("subscription_plans").select("id").eq("code", planCode).single();
    const reference = `chk_e2e_${suffix}`;
    const { data: pay, error } = await admin
      .from("payments")
      .insert({ user_id: student.id, purpose: "subscription", plan_id: plan!.id, amount_dzd: 2000, total_dzd: 2000, method: "cib", provider: "chargily", provider_reference: reference })
      .select("id")
      .single();
    if (error) throw error;
    const send = (event: object, signature?: string) => {
      const body = JSON.stringify(event);
      return request.post("/api/webhooks/chargily", {
        data: body,
        headers: { "content-type": "application/json", signature: signature ?? createHmac("sha256", CHARGILY_KEY).update(body).digest("hex") },
      });
    };
    const paid = (amount: number) => ({ id: `evt_${suffix}_${amount}`, entity: "event", type: "checkout.paid", data: { id: reference, amount, metadata: { payment_id: pay.id } } });

    expect((await send(paid(2000), "0".repeat(64))).status()).toBe(403);
    expect((await send(paid(1))).status()).toBe(422);
    expect((await admin.from("payments").select("status").eq("id", pay.id).single()).data!.status).toBe("pending");
    expect((await send(paid(2000))).status()).toBe(200);
    expect((await send(paid(2000))).status()).toBe(200);
    expect((await admin.from("payments").select("status").eq("id", pay.id).single()).data!.status).toBe("paid");
    const { count } = await admin.from("subscriptions").select("id", { count: "exact", head: true }).eq("payment_id", pay.id);
    expect(count).toBe(1);
    const { data: events } = await admin.from("payment_events").select("event_type").eq("payment_id", pay.id);
    expect(events!.length).toBeGreaterThanOrEqual(2);
  });
});
