import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import path from "node:path";
import { expect, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const env = Object.fromEntries(
  readFileSync(path.join(__dirname, "../../supabase/local/local-stack.env"), "utf8")
    .split("\n")
    .filter((line) => line.includes("=") && !line.startsWith("#"))
    .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]),
);

export const admin = createClient("http://127.0.0.1:54321", env.SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

export const PASSWORD = "Passe-Test-2026";

export function uniqueEmail(prefix: string) {
  return `${prefix}-${randomUUID().slice(0, 8)}@example.com`;
}

/** Creates a confirmed account through the server-side admin API (staff path). */
export async function createAccount(roles: string[], fullName = "حساب اختبار") {
  const email = uniqueEmail("e2e");
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    app_metadata: { created_by_admin: true },
    user_metadata: { full_name: fullName, level_code: "3AS", stream_code: "SE" },
  });
  if (error || !data.user) throw error ?? new Error("createUser failed");
  for (const role of roles.filter((r) => r !== "student")) {
    const { error: e } = await admin.from("user_roles").insert({ user_id: data.user.id, role });
    if (e) throw e;
  }
  if (!roles.includes("student")) {
    await admin.from("user_roles").delete().eq("user_id", data.user.id).eq("role", "student");
  }
  return { id: data.user.id, email };
}

/** Waits for the newest e-mail sent to an address and returns its first /auth/confirm link. */
export async function confirmLinkFor(email: string): Promise<string> {
  for (let attempt = 0; attempt < 40; attempt++) {
    const res = await fetch(`http://127.0.0.1:54324/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}&limit=1`);
    const body = (await res.json()) as { messages: { ID: string }[] };
    if (body.messages?.length) {
      const msg = (await (await fetch(`http://127.0.0.1:54324/api/v1/message/${body.messages[0].ID}`)).json()) as { HTML: string };
      const match = msg.HTML.match(/href="([^"]*\/auth\/confirm\?[^"]+)"/);
      if (match) return match[1].replaceAll("&amp;", "&");
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No confirmation e-mail for ${email}`);
}

export async function login(page: Page, email: string, password = PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("البريد الإلكتروني").fill(email);
  await page.getByLabel("كلمة المرور", { exact: true }).fill(password);
  await page.getByRole("button", { name: "دخول" }).click();
  await expect(page).toHaveURL(/\/dashboard\//);
}
