import { expect, test } from "@playwright/test";
import { createAccount, login } from "./helpers";

async function expectNoHorizontalScroll(page: import("@playwright/test").Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
}

test.describe("responsive layouts", () => {
  for (const path of ["/", "/login", "/signup", "/legal", "/fr"]) {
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
});
