import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests run against a production build (`npm run build`) served by
 * `next start`, talking to the local Supabase stack (`npm run db:up`).
 */
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: "http://localhost:3000",
    trace: "off",
    locale: "ar-DZ",
    timezoneId: "Africa/Algiers",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, testIgnore: /responsive/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /responsive/ },
    { name: "tablet", use: { ...devices["Desktop Chrome"], viewport: { width: 820, height: 1180 }, hasTouch: true }, testMatch: /responsive/ },
  ],
  webServer: {
    command: "npm run start",
    url: "http://localhost:3000",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    // A fake test-mode key: card checkout is offered and the webhook route is
    // live, so its signature handling can be tested. It never reaches a real account.
    env: { CHARGILY_SECRET_KEY: process.env.CHARGILY_SECRET_KEY ?? "test_sk_e2e_local_only_0000000000" },
  },
});
