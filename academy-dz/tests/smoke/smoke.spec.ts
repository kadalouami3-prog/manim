import { expect, test, type Page } from "@playwright/test";

/**
 * Read-only checks after a deployment. Each test name says, in plain words,
 * what a failure means; docs/ar/maintenance.md explains what to do.
 */

const isPublicSite = (baseURL: string | undefined) => Boolean(baseURL?.startsWith("https://"));

/** Collects JavaScript errors and console errors (a blocked script shows up here too). */
function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`page error: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(`console: ${m.text()}`);
  });
  return errors;
}

test("the health check answers: site and database are working", async ({ request }) => {
  const res = await request.get("/api/health");
  const body = await res.json().catch(() => null);
  expect(res.status(), `health check answered ${res.status()}: ${JSON.stringify(body)}`).toBe(200);
  expect(body).toMatchObject({ status: "ok", database: "ok", configuration: "ok" });
});

test("the home page opens in Arabic, right to left, without errors", async ({ page }) => {
  const errors = watchErrors(page);
  const res = await page.goto("/", { waitUntil: "networkidle" });
  expect(res?.status()).toBe(200);
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page).toHaveTitle(/ACADEMY DZ/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(errors).toEqual([]);
});

test("public pages open", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/login");
  await expect(page.getByLabel("البريد الإلكتروني")).toBeVisible();
  await expect(page.getByLabel("كلمة المرور", { exact: true })).toBeVisible();
  // French and English last: opening them makes the site remember that language.
  for (const path of ["/courses", "/signup", "/legal", "/fr", "/en"]) {
    const res = await page.goto(path, { waitUntil: "networkidle" });
    expect(res?.status(), path).toBe(200);
    await expect(page.getByRole("heading", { level: 1 }).first(), path).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test("dashboards are closed to visitors who are not signed in", async ({ page, request }) => {
  await page.goto("/dashboard/admin");
  await expect(page).toHaveURL(/\/login/);
  const receipt = await request.get("/api/receipts/00000000-0000-4000-8000-000000000000", { maxRedirects: 0 });
  expect([401, 403, 404]).toContain(receipt.status());
});

test("unknown pages answer 404", async ({ request }) => {
  expect((await request.get("/smoke-test-page-that-does-not-exist")).status()).toBe(404);
});

test("security headers are sent", async ({ request, baseURL }) => {
  const headers = (await request.get("/")).headers();
  expect(headers["content-security-policy"]).toContain("default-src 'self'");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  if (isPublicSite(baseURL)) expect(headers["strict-transport-security"]).toContain("max-age=");
});

test("search engines, link previews and phone installation are set up", async ({ page, request, baseURL }) => {
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("Disallow: /dashboard");
  expect(robots).toMatch(/Sitemap: https?:\/\//);

  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.status()).toBe(200);
  const xml = await sitemap.text();
  expect(xml).toContain("<urlset");
  if (isPublicSite(baseURL)) {
    // Links pointing to localhost mean NEXT_PUBLIC_SITE_URL is missing or wrong in Vercel.
    expect(xml, "sitemap links point to localhost: set NEXT_PUBLIC_SITE_URL in Vercel").not.toContain("localhost");
    expect(robots).not.toContain("localhost");
  }

  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest.name).toContain("ACADEMY DZ");
  for (const icon of manifest.icons as { src: string }[]) {
    expect((await request.get(icon.src)).status(), icon.src).toBe(200);
  }

  await page.goto("/");
  const ogImage = await page.locator('meta[property="og:image"]').getAttribute("content");
  expect(ogImage).toBeTruthy();
  const image = await request.get(new URL(ogImage!).pathname + new URL(ogImage!).search);
  expect(image.status()).toBe(200);
  expect(image.headers()["content-type"]).toContain("image/png");
});
