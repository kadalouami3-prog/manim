import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { anon, createUser, sql } from "./helpers";

describe("platform status", () => {
  it("is for the super administrator only", async () => {
    for (const role of ["student", "teacher", "content_manager"] as const) {
      const u = await createUser([role]);
      expect((await u.client.rpc("system_status")).error?.code).toBe("42501");
    }
    expect((await anon().rpc("system_status")).error).not.toBeNull();
  });

  it("reports the migration the database is at, buckets and launch readiness", async () => {
    const sa = await createUser(["super_admin"]);
    const { data, error } = await sa.client.rpc("system_status");
    expect(error).toBeNull();
    const files = readdirSync(join(__dirname, "../../supabase/migrations")).filter((f) => f.endsWith(".sql")).sort();
    expect(data.last_migration).toBe(files.at(-1)!.split("_")[0]);
    expect(data.migrations).toBe(files.length);
    expect(data.buckets).toEqual(["avatars", "course-covers", "course-resources", "exam-papers", "payment-receipts", "question-images"]);
    expect(data.counts.levels).toBeGreaterThanOrEqual(7);
    expect(data.counts.super_admins).toBeGreaterThanOrEqual(1);
    expect(typeof data.settings.registration_open).toBe("boolean");

    // Launch readiness follows the real settings.
    const [before] = await sql<{ value: unknown }>(`select value from platform_settings where key = 'payments.bank_transfer_instructions'`);
    await sql(`update platform_settings set value = 'null'::jsonb where key = 'payments.bank_transfer_instructions'`);
    expect((await sa.client.rpc("system_status")).data.settings.bank_transfer).toBe(false);
    await sql(`update platform_settings set value = '"CCP 123"'::jsonb where key = 'payments.bank_transfer_instructions'`);
    expect((await sa.client.rpc("system_status")).data.settings.bank_transfer).toBe(true);
    await sql(`update platform_settings set value = $1::jsonb where key = 'payments.bank_transfer_instructions'`, [JSON.stringify(before.value)]);
  });
});
