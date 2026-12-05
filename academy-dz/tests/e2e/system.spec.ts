import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { admin, createAccount, login } from "./helpers";

const stackEnv = readFileSync(path.join(__dirname, "../../supabase/local/local-stack.env"), "utf8");
const secretValue = (name: string) => stackEnv.match(new RegExp(`^${name}=(.+)$`, "m"))?.[1] ?? "";

test.describe("phase 9: platform status", () => {
  test("the super admin sees configuration, database and launch readiness, without any secret value", async ({ page }) => {
    const sa = await createAccount(["super_admin"], "المدير العام");
    await login(page, sa.email);
    await expect(page.getByTestId("system-alert")).toHaveCount(0);
    await page.getByRole("navigation").getByRole("link", { name: "حالة المنصة" }).first().click();
    await expect(page).toHaveURL(/\/dashboard\/admin\/system$/);
    await expect(page.getByRole("heading", { level: 1, name: "حالة المنصة" })).toBeVisible();

    // The local stack is fully configured and migrated: nothing blocks the platform.
    await expect(page.getByTestId("system-summary").getByRole("alert")).toHaveCount(0);
    await expect(page.getByTestId("schema-state")).toHaveAttribute("data-state", "ok");
    await expect(page.getByText("قاعدة البيانات مطابقة للكود.")).toBeVisible();
    const envList = page.getByRole("list", { name: "إعدادات النشر" });
    await expect(envList.locator('li[data-state="error"]')).toHaveCount(0);
    await expect(envList.getByText("عنوان مشروع Supabase")).toBeVisible();
    await expect(envList.getByText("مضبوط (وضع الاختبار).")).toBeVisible();
    await expect(page.getByTestId("launch-checklist").locator("li")).toHaveCount(8);

    const html = await page.content();
    for (const name of ["SERVICE_ROLE_KEY", "JWT_SECRET", "POSTGRES_PASSWORD"]) {
      const value = secretValue(name);
      expect(value.length, name).toBeGreaterThan(10);
      expect(html, name).not.toContain(value);
    }
    expect(html).not.toContain("test_sk_e2e_local_only");
  });

  test("the launch checklist follows the real settings", async ({ page }) => {
    const key = "support.contact_email";
    const { data: before } = await admin.from("platform_settings").select("value").eq("key", key).single();
    try {
      const sa = await createAccount(["super_admin"]);
      await login(page, sa.email);
      const item = () => page.getByTestId("launch-checklist").locator("li").filter({ hasText: "بريد الدعم مضبوط" });

      await admin.from("platform_settings").update({ value: "" }).eq("key", key);
      await page.goto("/dashboard/admin/system");
      await expect(item()).toHaveAttribute("data-done", "false");
      await item().getByRole("link", { name: "افتح" }).click();
      await expect(page).toHaveURL(/\/dashboard\/admin\/settings$/);

      await admin.from("platform_settings").update({ value: "support@example.com" }).eq("key", key);
      await page.goto("/dashboard/admin/system");
      await expect(item()).toHaveAttribute("data-done", "true");
      await expect(item().getByRole("link")).toHaveCount(0);
    } finally {
      // "" means "not set", like the JSON null of a fresh database (the API cannot write a JSON null).
      await admin.from("platform_settings").update({ value: before?.value ?? "" }).eq("key", key);
    }
  });

  test("other roles cannot open it", async ({ page }) => {
    for (const [role, home] of [
      ["student", "/dashboard/student"],
      ["teacher", "/dashboard/teacher"],
      ["content_manager", "/dashboard/content"],
    ] as const) {
      await page.context().clearCookies();
      const user = await createAccount([role]);
      await login(page, user.email);
      await page.goto("/dashboard/admin/system");
      await expect(page).toHaveURL(new RegExp(`${home}$`));
    }
  });

  test("the public health check says only whether the site works", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.status()).toBe(200);
    expect(res.headers()["cache-control"]).toContain("no-store");
    const body = await res.json();
    expect(Object.keys(body).sort()).toEqual(["configuration", "database", "schema", "status", "time", "version"]);
    expect(body).toMatchObject({ status: "ok", database: "ok", configuration: "ok" });
    expect(body.schema).toMatch(/^\d{14}$/);
  });
});
