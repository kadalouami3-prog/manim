import { devices, test } from "@playwright/test";
import { createAccount, login } from "./helpers";

// Visual review helper, skipped in normal runs: SCREENSHOTS=<dir> npx playwright test screenshots --project desktop
test("capture dashboard screenshots", async ({ browser }) => {
  const out = process.env.SCREENSHOTS;
  test.skip(!out, "set SCREENSHOTS=<dir> to capture");
  const student = await createAccount(["student"], "أمينة بن علي");
  const sa = await createAccount(["super_admin"], "المدير العام");

  const phone = await (await browser.newContext({ ...devices["Pixel 7"], locale: "ar-DZ" })).newPage();
  await login(phone, student.email);
  await phone.screenshot({ path: `${out}/student-phone.png` });
  await phone.goto("/dashboard/profile");
  await phone.screenshot({ path: `${out}/profile-phone.png` });

  const desk = await (await browser.newContext({ viewport: { width: 1366, height: 900 }, locale: "ar-DZ" })).newPage();
  await login(desk, sa.email);
  await desk.screenshot({ path: `${out}/admin-desktop.png` });
});
