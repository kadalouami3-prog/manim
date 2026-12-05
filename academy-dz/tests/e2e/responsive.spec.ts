import { expect, test } from "@playwright/test";
import { createAccount, login } from "./helpers";

async function expectNoHorizontalScroll(page: import("@playwright/test").Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
}

test.describe("responsive layouts", () => {
  for (const path of ["/", "/courses", "/exercises", "/exams", "/login", "/signup", "/legal", "/fr"]) {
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
    await bottomNav.getByRole("link", { name: "نتائج امتحاناتي" }).click();
    await expect(page).toHaveURL(/\/dashboard\/student\/exams$/);
    await expectNoHorizontalScroll(page);
    // The profile stays one tap away in the phone menu.
    await page.getByRole("button", { name: "فتح القائمة" }).click();
    await page.getByRole("dialog").getByRole("link", { name: "الملف الشخصي" }).click();
    await expect(page).toHaveURL(/\/dashboard\/profile$/);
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
