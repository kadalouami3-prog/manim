import { expect, test } from "@playwright/test";

test.describe("public pages", () => {
  test("the Arabic landing page is right-to-left and shows the curriculum from the database", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("html")).toHaveAttribute("lang", "ar");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("الرياضيات والفيزياء");
    const curriculum = page.locator("#curriculum");
    await expect(curriculum.getByText("السنة الرابعة متوسط")).toBeVisible();
    await expect(curriculum.getByText("تحضير شهادة البكالوريا")).toBeVisible();
    await expect(curriculum.getByText("علوم تجريبية").first()).toBeVisible();
    // Mathematics is rendered with KaTeX and kept left-to-right.
    await expect(page.locator(".katex").first()).toHaveCSS("direction", "ltr");
  });

  test("switching to French changes the language and direction", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "اللغة" }).first().click();
    await page.getByRole("menuitem", { name: "Français" }).click();
    await expect(page).toHaveURL(/\/fr$/);
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
    await expect(page.getByRole("link", { name: "Se connecter" }).first()).toBeVisible();
  });

  test("main navigation buttons lead somewhere real", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "ابدأ مجانًا" }).first().click();
    await expect(page).toHaveURL(/\/signup$/);
    await page.goto("/");
    await page.getByRole("link", { name: "للأساتذة" }).first().click();
    await expect(page).toHaveURL(/\/signup\?type=teacher$/);
    await page.goto("/legal");
    await expect(page.getByRole("heading", { name: "شروط الاستخدام وسياسة الخصوصية" })).toBeVisible();
  });

  test("unknown pages return a localized 404", async ({ page }) => {
    const res = await page.goto("/this-page-does-not-exist");
    expect(res?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "الصفحة غير موجودة" })).toBeVisible();
  });

  test("security headers are sent", async ({ request }) => {
    const res = await request.get("/");
    const headers = res.headers();
    expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-powered-by"]).toBeUndefined();
  });
});
