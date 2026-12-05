/**
 * Source-level security guards: where secrets may be read, which modules may
 * use the service-role client, and that browser code never imports them.
 * (The built bundle itself is scanned by `npm run check:bundle`.)
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "../..");
const SRC = join(ROOT, "src");

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx|mjs|js)$/.test(name) ? [full] : [];
  });
}

const files = sourceFiles(SRC).map((full) => ({ path: relative(ROOT, full), text: readFileSync(full, "utf8") }));
const isClient = (text: string) => /^\s*["']use client["']/.test(text);

describe("security guards in the source", () => {
  it("modules holding secrets are marked server-only", () => {
    for (const path of ["src/lib/supabase/admin.ts", "src/lib/supabase/server.ts", "src/lib/auth/session.ts", "src/lib/chargily.ts"]) {
      const text = readFileSync(join(ROOT, path), "utf8");
      expect(text.startsWith('import "server-only";'), `${path} must start with import "server-only"`).toBe(true);
    }
  });

  it("only the payment webhook and checkout use the service-role client", () => {
    // hasAdminCredentials() (a yes/no check) may be used by other server modules.
    const users = files.filter((f) => f.path !== "src/lib/supabase/admin.ts" && f.text.includes("createAdminClient")).map((f) => f.path);
    expect(users.sort()).toEqual(["src/app/api/webhooks/chargily/route.ts", "src/features/billing/actions.ts"]);
  });

  it("browser components never import server-only modules", () => {
    const serverModules = ["@/lib/supabase/admin", "@/lib/supabase/server", "@/lib/auth/session", "@/lib/chargily", "@/lib/data/"];
    const offenders = files
      .filter((f) => isClient(f.text))
      .flatMap((f) => {
        // Value imports, single- or multi-line; `import type` is erased at build time, so it is allowed.
        const imported = [...f.text.matchAll(/^\s*import\s+(?!type\b)[^;]*?from\s+["']([^"']+)["']/gm)].map((m) => m[1]);
        return serverModules.filter((m) => imported.some((spec) => spec.startsWith(m))).map((m) => `${f.path} → ${m}`);
      });
    expect(offenders).toEqual([]);
  });

  it("secrets are read only on the server, never through NEXT_PUBLIC_ variables", () => {
    const publicSecret = /NEXT_PUBLIC_[A-Z_]*(SECRET|SERVICE|PRIVATE|PASSWORD)/;
    const sources = [...files, { path: ".env.example", text: readFileSync(join(ROOT, ".env.example"), "utf8") }];
    expect(sources.filter((f) => publicSecret.test(f.text)).map((f) => f.path)).toEqual([]);
    const readers = files.filter((f) => /process\.env\.(SUPABASE_SECRET_KEY|SUPABASE_SERVICE_ROLE_KEY|CHARGILY_SECRET_KEY)/.test(f.text));
    expect(readers.filter((f) => isClient(f.text)).map((f) => f.path)).toEqual([]);
  });

  it("no key, token or password is written in the source", () => {
    const patterns = [
      /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/, // JWT
      /sb_secret_[A-Za-z0-9_-]{10,}/,
      /\b(?:test|live)_sk_[A-Za-z0-9]{16,}/,
      /-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/,
      /postgres(?:ql)?:\/\/[^\s:@/"']+:[^\s@/"']+@/,
    ];
    const offenders = files.filter((f) => patterns.some((p) => p.test(f.text))).map((f) => f.path);
    expect(offenders).toEqual([]);
  });

  it("every server action file checks who is calling", () => {
    const guard = /\b(getViewer|requireViewer|requireUser|requireArea|requirePermission|auth\.getUser|auth\.getClaims|createClient)\(/;
    const actions = files.filter((f) => /^\s*["']use server["']/.test(f.text));
    expect(actions.length).toBeGreaterThan(5);
    expect(actions.filter((f) => !guard.test(f.text)).map((f) => f.path)).toEqual([]);
  });
});
