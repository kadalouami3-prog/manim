import { expect, test } from "@playwright/test";
import { admin, confirmLinkFor, createAccount, login, PASSWORD, uniqueEmail } from "./helpers";

test.describe("roles and dashboards", () => {
  test("teacher application: sign-up → pending page → admin approval → teacher area", async ({ browser }) => {
    // 1. A teacher signs up and confirms the e-mail.
    const teacherEmail = uniqueEmail("prof");
    const teacher = await (await browser.newContext()).newPage();
    await teacher.goto("/signup?type=teacher");
    await expect(teacher.getByRole("radio", { name: "أستاذ" })).toBeChecked();
    await teacher.getByLabel("الاسم الكامل").fill("الأستاذ كريم");
    await teacher.getByLabel("البريد الإلكتروني").fill(teacherEmail);
    await teacher.getByLabel("كلمة المرور", { exact: true }).fill(PASSWORD);
    await teacher.getByRole("checkbox").check();
    await teacher.getByRole("button", { name: "إنشاء الحساب" }).click();
    await teacher.goto(await confirmLinkFor(teacherEmail));

    // 2. No role yet: the application page is the home, and details can be added.
    await expect(teacher).toHaveURL(/\/dashboard\/application$/);
    await expect(teacher.getByText("حالة الطلب: قيد المراجعة")).toBeVisible();
    await teacher.getByLabel("الرياضيات").check();
    await teacher.getByLabel("سنوات الخبرة").fill("7");
    await teacher.getByLabel("المؤهلات (الشهادة، المؤسسة…)").fill("ليسانس رياضيات");
    await teacher.getByRole("button", { name: "حفظ معلومات الطلب" }).click();
    await expect(teacher.getByText("تم حفظ معلومات طلبك.")).toBeVisible();

    // The teacher cannot open the teacher area before approval.
    await teacher.goto("/dashboard/teacher");
    await expect(teacher).toHaveURL(/\/dashboard\/application$/);

    // 3. The super admin approves it.
    const sa = await createAccount(["super_admin"], "المدير");
    const adminPage = await (await browser.newContext()).newPage();
    await login(adminPage, sa.email);
    await expect(adminPage).toHaveURL(/\/dashboard\/admin$/);
    await adminPage.goto("/dashboard/admin/applications");
    const card = adminPage.locator("li", { hasText: teacherEmail });
    await expect(card.getByText("ليسانس رياضيات")).toBeVisible();
    await expect(card.getByText("7 سنوات خبرة")).toBeVisible();
    await card.getByRole("button", { name: "قبول" }).click();
    await expect(adminPage.getByText("تم قبول الطلب ومنح صلاحيات الأستاذ.")).toBeVisible();
    await expect(adminPage.locator("li", { hasText: teacherEmail })).toHaveCount(0);

    // 4. The teacher now lands in the teacher area.
    await teacher.goto("/dashboard");
    await expect(teacher).toHaveURL(/\/dashboard\/teacher$/);
    await expect(teacher.getByRole("heading", { name: "لوحة الأستاذ" })).toBeVisible();
  });

  test("students cannot open admin, content or teacher areas", async ({ page }) => {
    const { email } = await createAccount(["student"]);
    await login(page, email);
    for (const area of ["admin", "admin/applications", "content", "teacher"]) {
      await page.goto(`/dashboard/${area}`);
      await expect(page).toHaveURL(/\/dashboard\/student$/);
    }
  });

  test("admin overview shows live counts from the database", async ({ page }) => {
    const sa = await createAccount(["super_admin"]);
    const { count } = await admin.from("profiles").select("id", { count: "exact", head: true });
    await login(page, sa.email);
    const card = page.locator("div", { has: page.getByText("إجمالي المستخدمين", { exact: true }) }).last();
    const shown = Number((await card.locator("p").first().innerText()).replace(/\D/g, ""));
    expect(shown).toBeGreaterThanOrEqual(count ?? 0);
    await expect(page.getByText(sa.email)).toBeVisible();
  });

  test("content managers reach the content area but not the admin area", async ({ page }) => {
    const cm = await createAccount(["content_manager"]);
    await login(page, cm.email);
    await expect(page).toHaveURL(/\/dashboard\/content$/);
    await page.goto("/dashboard/admin");
    await expect(page).toHaveURL(/\/dashboard\/content$/);
  });

  test("profile updates are saved to the database", async ({ page }) => {
    const { id, email } = await createAccount(["student"]);
    await login(page, email);
    await page.goto("/dashboard/profile");
    await page.getByLabel("الاسم الكامل").fill("نور الهدى");
    await page.getByLabel("رقم الهاتف").fill("0550 12 34 56");
    await page.getByLabel("الولاية").selectOption("16");
    await page.getByLabel("المستوى الدراسي").selectOption({ label: "السنة الرابعة متوسط" });
    await page.getByLabel("عدم الظهور").check();
    await page.getByRole("button", { name: "حفظ" }).click();
    await expect(page.getByText("تم حفظ التغييرات.")).toBeVisible();

    const { data } = await admin.from("profiles").select("full_name, phone, wilaya_code").eq("id", id).single();
    expect(data).toEqual({ full_name: "نور الهدى", phone: "0550123456", wilaya_code: 16 });
    const { data: sp } = await admin.from("student_profiles").select("stream_id, leaderboard_visibility, level:levels(code)").eq("user_id", id).single();
    expect(sp?.stream_id).toBeNull();
    expect(sp?.leaderboard_visibility).toBe("hidden");
    expect((sp?.level as unknown as { code: string }).code).toBe("4AM");
  });

  test("invalid phone numbers are rejected by the server", async ({ page }) => {
    const { email } = await createAccount(["student"]);
    await login(page, email);
    await page.goto("/dashboard/profile");
    await page.getByLabel("رقم الهاتف").fill("12ab");
    await page.getByRole("button", { name: "حفظ" }).click();
    await expect(page.getByText("أدخل رقم هاتف صحيحًا")).toBeVisible();
  });
});
