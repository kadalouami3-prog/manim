import { gzipSync } from "node:zlib";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { admin, createAccount, login } from "./helpers";

const WCAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

/** Runs axe (WCAG 2.1 A + AA) and fails with a readable list of violations. */
async function expectAccessible(page: Page, label: string) {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  const summary = violations.map((v) => `${label}: ${v.id} (${v.impact}) × ${v.nodes.length} — ${v.nodes[0]?.target.join(" ")}`);
  expect(summary, "accessibility violations").toEqual([]);
}

test.describe("phase 8: accessibility (axe, WCAG 2.1 AA)", () => {
  test.setTimeout(180_000);

  test("public pages, light and dark", async ({ page }) => {
    const { data: course } = await admin.from("courses").select("id").eq("status", "published").limit(1).single();
    const pages = ["/", "/courses", `/courses/${course!.id}`, "/login", "/signup", "/legal"];
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const url of pages) {
        await page.goto(url, { waitUntil: "networkidle" });
        await expectAccessible(page, `${scheme} ${url}`);
      }
    }
  });

  test("dashboards of every role", async ({ page }) => {
    const user = await createAccount(["super_admin", "teacher", "student"], "حساب الجودة");
    await login(page, user.email);
    for (const url of [
      "/dashboard/admin",
      "/dashboard/admin/users",
      "/dashboard/admin/payments",
      "/dashboard/admin/system",
      "/dashboard/content/analytics?days=90",
      "/dashboard/teacher",
      "/dashboard/teacher/courses",
      "/dashboard/teacher/analytics",
      "/dashboard/student",
      "/dashboard/student/courses",
      "/dashboard/student/achievements",
      "/dashboard/student/leaderboard",
      "/dashboard/billing",
      "/dashboard/profile",
    ]) {
      await page.goto(url, { waitUntil: "networkidle" });
      await expectAccessible(page, url);
    }
  });
});

/** JavaScript downloaded before the load event, gzip-compressed (what a phone on 3G/4G waits for). */
async function initialJs(page: Page, url: string) {
  const bodies: Promise<Buffer>[] = [];
  const onResponse = (res: import("@playwright/test").Response) => {
    if ((res.headers()["content-type"] ?? "").includes("javascript")) bodies.push(res.body().catch(() => Buffer.alloc(0)));
  };
  page.on("response", onResponse);
  await page.goto(url, { waitUntil: "load" });
  page.off("response", onResponse);
  const files = await Promise.all(bodies);
  return {
    kb: Math.round(files.reduce((sum, b) => sum + gzipSync(b).length, 0) / 1024),
    text: files.map((b) => b.toString("utf8")).join("\n"),
  };
}

test.describe("phase 8: performance budget", () => {
  // Measured at phase 8: about 215 KB on content pages and 320 KB on the sign-in forms.
  // Raise a budget only on purpose, with a reason in the commit.
  const budgets: [string, number][] = [
    ["/", 250],
    ["/courses", 250],
    ["/legal", 250],
    ["/login", 360],
    ["/signup", 360],
  ];
  for (const [url, budget] of budgets) {
    test(`${url} loads at most ${budget} KB of JavaScript`, async ({ browser }) => {
      const context = await browser.newContext();
      const { kb } = await initialJs(await context.newPage(), url);
      await context.close();
      expect(kb, `initial JavaScript on ${url} (gzip KB)`).toBeLessThanOrEqual(budget);
    });
  }

  test("content pages do not ship the Supabase client", async ({ browser }) => {
    const context = await browser.newContext();
    const { text } = await initialJs(await context.newPage(), "/");
    await context.close();
    expect(text.includes("GoTrueClient"), "the header must not import @/lib/supabase/client").toBe(false);
  });

  test("the header shows the dashboard button once signed in", async ({ page }) => {
    await page.goto("/");
    const header = page.locator("header");
    await expect(header.getByRole("link", { name: "تسجيل الدخول" }).first()).toBeVisible();
    const s = await createAccount(["student"]);
    await login(page, s.email);
    await page.goto("/");
    await header.getByRole("link", { name: "لوحة التحكم" }).first().click();
    await expect(page).toHaveURL(/\/dashboard\/student$/);
  });
});
