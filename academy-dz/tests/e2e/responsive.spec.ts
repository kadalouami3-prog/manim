import { expect, test } from "@playwright/test";
import { admin, createAccount, login } from "./helpers";

async function expectNoHorizontalScroll(page: import("@playwright/test").Page) {
  // clientWidth too: on an emulated phone, overflowing content can widen the layout viewport itself.
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - Math.min(window.innerWidth, document.documentElement.clientWidth),
  );
  expect(overflow).toBeLessThanOrEqual(1);
}

test.describe("responsive layouts", () => {
  for (const path of ["/", "/courses", "/login", "/signup", "/legal", "/fr"]) {
    test(`no horizontal scrolling on ${path}`, async ({ page }) => {
      await page.goto(path);
      await expectNoHorizontalScroll(page);
    });
  }

  test("the mobile menu opens and navigates", async ({ page, isMobile }) => {
    test.skip(!isMobile, "phone layout only");
    await page.goto("/");
    await page.getByRole("button", { name: "فتح القائمة" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("link", { name: "إنشاء حساب" }).click();
    await expect(page).toHaveURL(/\/signup$/);
  });

  test("dashboard uses bottom navigation on small screens", async ({ page, isMobile }) => {
    test.skip(!isMobile, "phone layout only");
    const { email } = await createAccount(["student"]);
    await login(page, email);
    const bottomNav = page.locator("nav.fixed");
    await expect(bottomNav).toBeVisible();
    await bottomNav.getByRole("link", { name: "الملف الشخصي" }).click();
    await expect(page).toHaveURL(/\/dashboard\/profile$/);
    await expectNoHorizontalScroll(page);
  });

  test("analytics pages fit the screen", async ({ page }) => {
    const teacher = await createAccount(["teacher"]);
    const { data: level } = await admin.from("levels").select("id").eq("code", "3AS").single();
    const { data: subject } = await admin.from("subjects").select("id").eq("code", "math").single();
    const { data: course } = await admin
      .from("courses")
      .insert({ teacher_id: teacher.id, level_id: level!.id, subject_id: subject!.id, title: "دورة بعنوان طويل نسبيًا لاختبار الجدول", status: "published", access_type: "free" })
      .select("id")
      .single();
    await admin.from("lessons").insert({ course_id: course!.id, title: "درس", status: "published" });
    await login(page, teacher.email);
    await page.goto(`/dashboard/teacher/analytics?course=${course!.id}`);
    await expect(page.getByRole("heading", { level: 1, name: "إحصائيات دوراتي" })).toBeVisible();
    await expectNoHorizontalScroll(page);

    await page.context().clearCookies();
    const sa = await createAccount(["super_admin"]);
    await login(page, sa.email);
    for (const days of ["7", "90"]) {
      await page.goto(`/dashboard/content/analytics?days=${days}`);
      await expect(page.getByRole("heading", { level: 1, name: "إحصائيات المنصة" })).toBeVisible();
      await expectNoHorizontalScroll(page);
    }
    await page.goto("/dashboard/admin/system");
    await expect(page.getByRole("heading", { level: 1, name: "حالة المنصة" })).toBeVisible();
    await expectNoHorizontalScroll(page);
  });

  test("every admin page is reachable from the phone menu", async ({ page, isMobile }) => {
    test.skip(!isMobile, "phone layout only");
    const sa = await createAccount(["super_admin"]);
    await login(page, sa.email);
    for (const [label, url] of [
      ["المستخدمون", /\/dashboard\/admin\/users$/],
      ["إعدادات المنصة", /\/dashboard\/admin\/settings$/],
      ["سجل العمليات", /\/dashboard\/admin\/audit$/],
      ["المسار الدراسي", /\/dashboard\/content\/curriculum$/],
    ] as const) {
      await page.getByRole("button", { name: "فتح القائمة" }).click();
      await page.getByRole("dialog").getByRole("link", { name: label }).click();
      await expect(page).toHaveURL(url);
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expectNoHorizontalScroll(page);
    }
  });
});
