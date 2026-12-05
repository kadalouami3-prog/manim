import { defineConfig, devices } from "@playwright/test";

/**
 * Post-deployment smoke test: a few read-only checks against a running site.
 * It creates no account and changes no data, so it is safe on the live site.
 *
 *   SMOKE_URL=https://your-domain npx playwright test -c playwright.smoke.config.ts
 *
 * Without SMOKE_URL it starts the local production build (`npm run build` first).
 * On GitHub: Actions → "ACADEMY DZ — smoke test" → Run workflow (see docs/ar/maintenance.md).
 */
const target = process.env.SMOKE_URL?.replace(/\/$/, "");

export default defineConfig({
  testDir: "./tests/smoke",
  fullyParallel: false,
  workers: 1,
  // A serverless site can be slow on its very first request after a deployment.
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: target ?? "http://localhost:3000",
    trace: "off",
    locale: "ar-DZ",
    timezoneId: "Africa/Algiers",
    ...devices["Desktop Chrome"],
  },
  webServer: target
    ? undefined
    : { command: "npm run start", url: "http://localhost:3000", reuseExistingServer: !process.env.CI, timeout: 120_000 },
});
