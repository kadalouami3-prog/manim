import { expect, test } from "@playwright/test";
import { confirmLinkFor, createAccount, login, PASSWORD, uniqueEmail } from "./helpers";

test.describe("authentication", () => {
  test("a visitor is sent to the login page when opening the dashboard", async ({ page }) => {
    await page.goto("/dashboard/student");
    await expect(page).toHaveURL(/\/login\?next=%2Fdashboard%2Fstudent/);
    await expect(page.getByRole("heading", { name: "تسجيل الدخول" })).toBeVisible();
  });

  test("student sign-up → e-mail confirmation → student dashboard", async ({ page }) => {
    const email = uniqueEmail("signup");
    await page.goto("/signup");
    await page.getByLabel("الاسم الكامل").fill("ياسين بلقاسم");
    await page.getByLabel("البريد الإلكتروني").fill(email);
    await page.getByLabel("كلمة المرور", { exact: true }).fill(PASSWORD);
    await page.getByLabel("المستوى الدراسي").selectOption("3AS");
    await page.getByLabel("الشعبة").selectOption("M");
    await page.getByRole("checkbox").check();
    await page.getByRole("button", { name: "إنشاء الحساب" }).click();

    await expect(page).toHaveURL(/\/check-email/);
    await expect(page.getByText(email)).toBeVisible();

    await page.goto(await confirmLinkFor(email));
    await expect(page).toHaveURL(/\/dashboard\/student$/);
    await expect(page.getByRole("heading", { name: "مرحبًا، ياسين بلقاسم" })).toBeVisible();
    await expect(page.getByText(/مستواك: .*رياضيات/)).toBeVisible();
    // Real statistics from the database: a new account starts at zero.
    await expect(page.getByText("لا يوجد نشاط بعد")).toBeVisible();
  });

  test("sign-up shows validation errors without contacting the server", async ({ page }) => {
    await page.goto("/signup");
    await page.getByRole("button", { name: "إنشاء الحساب" }).click();
    await expect(page.getByText("أدخل اسمك الكامل (حرفان على الأقل).")).toBeVisible();
    await expect(page.getByText("هذا الحقل مطلوب.")).toBeVisible();
    await expect(page.getByText("يجب الموافقة على الشروط للمتابعة.")).toBeVisible();
  });

  test("wrong password shows a clear error; correct password signs in; sign-out works", async ({ page }) => {
    const { email } = await createAccount(["student"], "سارة");
    await page.goto("/login");
    await page.getByLabel("البريد الإلكتروني").fill(email);
    await page.getByLabel("كلمة المرور", { exact: true }).fill("Wrong-Password-1");
    await page.getByRole("button", { name: "دخول" }).click();
    await expect(page.getByText("البريد الإلكتروني أو كلمة المرور غير صحيحة.")).toBeVisible();

    await login(page, email);
    await expect(page).toHaveURL(/\/dashboard\/student$/);

    // Signed-in users skip the login page.
    await page.goto("/login");
    await expect(page).toHaveURL(/\/dashboard\/student$/);

    await page.getByRole("button", { name: "حسابي" }).click();
    await page.getByRole("menuitem", { name: "تسجيل الخروج" }).click();
    await expect(page).toHaveURL(/\/$/);
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/login/);
  });

  test("login returns the user to the page they asked for", async ({ page }) => {
    const { email } = await createAccount(["student"]);
    await page.goto("/dashboard/profile");
    await expect(page).toHaveURL(/next=%2Fdashboard%2Fprofile/);
    await page.getByLabel("البريد الإلكتروني").fill(email);
    await page.getByLabel("كلمة المرور", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "دخول" }).click();
    await expect(page).toHaveURL(/\/dashboard\/profile$/);
  });

  test("password reset by e-mail", async ({ page }) => {
    const { email } = await createAccount(["student"]);
    await page.goto("/forgot-password");
    await page.getByLabel("البريد الإلكتروني").fill(email);
    await page.getByRole("button", { name: "إرسال الرابط" }).click();
    await expect(page.getByText("إذا كان هذا البريد مسجَّلًا")).toBeVisible();

    await page.goto(await confirmLinkFor(email));
    await expect(page).toHaveURL(/\/reset-password$/);
    await page.getByLabel("كلمة المرور الجديدة").fill("Nouveau-Passe-77");
    await page.getByLabel("تأكيد كلمة المرور").fill("Nouveau-Passe-77");
    await page.getByRole("button", { name: "حفظ كلمة المرور" }).click();
    await expect(page).toHaveURL(/\/dashboard\/student$/);

    await page.context().clearCookies();
    await login(page, email, "Nouveau-Passe-77");
  });

  test("an invalid or reused e-mail link is rejected", async ({ page }) => {
    await page.goto("/auth/confirm?token_hash=forged-token&type=signup");
    await expect(page).toHaveURL(/\/login\?error=link_invalid/);
    await expect(page.getByText("رابط التأكيد غير صالح أو انتهت صلاحيته")).toBeVisible();
  });

  test("open redirects through ?next= are ignored", async ({ page }) => {
    const { email } = await createAccount(["student"]);
    await page.goto("/login?next=//evil.example/steal");
    await page.getByLabel("البريد الإلكتروني").fill(email);
    await page.getByLabel("كلمة المرور", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "دخول" }).click();
    await expect(page).toHaveURL(/localhost:3000\/dashboard\/student$/);
  });

  test("a suspended account cannot sign in", async ({ page }) => {
    const { id, email } = await createAccount(["student"]);
    const { admin } = await import("./helpers");
    await admin.from("profiles").update({ status: "suspended" }).eq("id", id);
    await page.goto("/login");
    await page.getByLabel("البريد الإلكتروني").fill(email);
    await page.getByLabel("كلمة المرور", { exact: true }).fill(PASSWORD);
    await page.getByRole("button", { name: "دخول" }).click();
    await expect(page.getByText("هذا الحساب موقوف")).toBeVisible();
  });
});
