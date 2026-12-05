import { describe, expect, it } from "vitest";
import { checkEnvironment, jwtRole, secretKind } from "@/lib/env-check";

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
const jwt = (role: string) => `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${b64({ iss: "supabase", role })}.c2lnbmF0dXJlLXZhbHVl`;

const good = {
  NEXT_PUBLIC_SUPABASE_URL: "https://abcd.supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_abcdefghijklmnopqrstuv",
  SUPABASE_SECRET_KEY: "sb_secret_abcdefghijklmnopqrstuvwxyz",
  NEXT_PUBLIC_SITE_URL: "https://academy.dz",
  CHARGILY_SECRET_KEY: "live_sk_abcdefghijklmnopqrstuvwxyz",
};

describe("environment check", () => {
  it("recognises secret shapes and JWT roles", () => {
    expect(jwtRole(jwt("anon"))).toBe("anon");
    expect(jwtRole(jwt("service_role"))).toBe("service_role");
    expect(jwtRole("not.a.jwt")).toBeNull();
    expect(secretKind(jwt("anon"))).toBeNull();
    expect(secretKind(jwt("service_role"))).toContain("service_role");
    expect(secretKind("sb_secret_x")).toContain("Supabase secret");
    expect(secretKind("test_sk_x")).toContain("Chargily");
    expect(secretKind("postgresql://postgres:pw@db.x.supabase.co:5432/postgres")).toContain("password");
    expect(secretKind("sb_publishable_x")).toBeNull();
  });

  it("a complete production configuration has no errors and no warnings", () => {
    const r = checkEnvironment(good, { production: true });
    expect(r.errors).toEqual([]);
    expect(r.warnings).toEqual([]);
    expect(r.items.every((i) => i.state === "ok")).toBe(true);
  });

  it("a secret in a NEXT_PUBLIC_ variable is always an error, in any environment", () => {
    for (const leaked of [good.SUPABASE_SECRET_KEY, jwt("service_role"), good.CHARGILY_SECRET_KEY]) {
      const r = checkEnvironment({ ...good, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: leaked }, { production: false });
      expect(r.errors.join(" ")).toContain("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
    }
    const other = checkEnvironment({ ...good, NEXT_PUBLIC_DEBUG_DB: "postgres://postgres:pw@host:5432/db" }, { production: false });
    expect(other.errors.join(" ")).toContain("NEXT_PUBLIC_DEBUG_DB");
  });

  it("missing Supabase settings stop production but only warn elsewhere", () => {
    const env = { ...good, NEXT_PUBLIC_SUPABASE_URL: undefined, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: undefined };
    expect(checkEnvironment(env, { production: true }).errors).toHaveLength(2);
    const dev = checkEnvironment(env, { production: false });
    expect(dev.errors).toEqual([]);
    expect(dev.warnings).toHaveLength(2);
  });

  it("explains common mix-ups", () => {
    const swapped = checkEnvironment({ ...good, SUPABASE_SECRET_KEY: good.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY }, { production: true });
    expect(swapped.errors.join(" ")).toContain("publishable key");
    const testMode = checkEnvironment({ ...good, CHARGILY_SECRET_KEY: "test_sk_abcdefghijklmnop" }, { production: true });
    expect(testMode.warnings.join(" ")).toContain("TEST mode");
    expect(checkEnvironment({ ...good, CHARGILY_SECRET_KEY: "pk_wrong" }, { production: true }).errors.join(" ")).toContain("Chargily");
    expect(checkEnvironment({ ...good, NEXT_PUBLIC_SITE_URL: "http://academy.dz" }, { production: true }).errors.join(" ")).toContain("https://");
    const local = checkEnvironment({ ...good, NEXT_PUBLIC_SITE_URL: "http://localhost:3000", NEXT_PUBLIC_SUPABASE_URL: "http://127.0.0.1:54321" }, { production: false });
    expect(local.errors).toEqual([]);
  });

  it("never repeats a value in its report", () => {
    const leaked = { ...good, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: good.SUPABASE_SECRET_KEY };
    const text = JSON.stringify(checkEnvironment(leaked, { production: true }));
    for (const value of Object.values(good)) expect(text).not.toContain(value);
  });
});
