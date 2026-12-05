/**
 * Checks the deployment's environment variables and explains problems in plain
 * words. Used at build time (next.config.ts: a leaked secret stops the build),
 * when the server starts (instrumentation.ts: logged in Vercel's logs) and on
 * the super admin's "platform status" page. Reports names and states only,
 * never values. No imports, so next.config.ts can load it directly.
 */

export type Env = Record<string, string | undefined>;

export interface EnvItem {
  /** Which setting: supabaseUrl, publishableKey, secretKey, siteUrl, chargily or publicSecret. */
  id: string;
  /** The exact situation, e.g. "chargily.test"; the status page translates it. */
  code: string;
  state: "ok" | "missing" | "warning" | "error";
  /** Variable concerned, for publicSecret (a name, never a value). */
  name?: string;
  /** Plain-English explanation for logs (the status page uses translations). */
  message: string;
}

export interface EnvReport {
  items: EnvItem[];
  /** Problems that must stop a production deployment. */
  errors: string[];
  warnings: string[];
}

const SECRET_SHAPES: { re: RegExp; what: string }[] = [
  { re: /^sb_secret_/, what: "a Supabase secret key" },
  { re: /^(test|live)_sk_/, what: "a Chargily secret key" },
  { re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/, what: "a private key" },
  { re: /^postgres(ql)?:\/\/[^:/@\s]+:[^@\s]+@/, what: "a database address with its password" },
];

/** The `role` claim of a Supabase JWT key (legacy anon / service_role keys), or null. */
export function jwtRole(value: string): string | null {
  const parts = value.split(".");
  if (parts.length !== 3 || !parts[0].startsWith("eyJ")) return null;
  try {
    const json = typeof atob === "function" ? atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")) : "";
    const role = JSON.parse(json).role;
    return typeof role === "string" ? role : null;
  } catch {
    return null;
  }
}

/** What kind of secret a value looks like, or null when it looks harmless. */
export function secretKind(value: string): string | null {
  const shape = SECRET_SHAPES.find((s) => s.re.test(value.trim()));
  if (shape) return shape.what;
  const role = jwtRole(value.trim());
  if (role && role !== "anon") return `a Supabase "${role}" key`;
  return null;
}

function isHttpsUrl(value: string | undefined, allowLocal: boolean): boolean {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || (allowLocal && url.protocol === "http:" && /^(localhost|127\.0\.0\.1)$/.test(url.hostname));
  } catch {
    return false;
  }
}

/**
 * @param production true for the live site (Vercel "production"): missing
 *   required settings are then errors rather than warnings.
 */
export function checkEnvironment(env: Env, { production }: { production: boolean }): EnvReport {
  const items: EnvItem[] = [];
  const add = (code: string, state: EnvItem["state"], message: string, name?: string) =>
    items.push({ id: code.split(".")[0], code, state, message, ...(name ? { name } : {}) });

  // 1. Secrets in NEXT_PUBLIC_ variables reach every visitor's browser.
  for (const [name, value] of Object.entries(env)) {
    if (!name.startsWith("NEXT_PUBLIC_") || !value) continue;
    const kind = secretKind(value);
    if (kind) {
      add(
        "publicSecret.leak",
        "error",
        `${name} contains ${kind}. Everything in a NEXT_PUBLIC_ variable is sent to every visitor's browser: ` +
          `delete it, create a new key in that service (the old one must be considered public), and put secrets ` +
          `only in variables without NEXT_PUBLIC_.`,
        name,
      );
    }
  }

  // 2. Supabase (required).
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  if (!url) add("supabaseUrl.missing", "missing", "NEXT_PUBLIC_SUPABASE_URL is not set: the site cannot reach its database.");
  else if (!isHttpsUrl(url, !production)) add("supabaseUrl.invalid", "error", "NEXT_PUBLIC_SUPABASE_URL must be the https://….supabase.co address of the project.");
  else add("supabaseUrl.ok", "ok", "Supabase address set.");

  const publishable = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!publishable) add("publishableKey.missing", "missing", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is not set: nobody can sign in.");
  else if (!secretKind(publishable)) add("publishableKey.ok", "ok", "Supabase publishable key set.");

  // 3. Server secret (optional: card payments, payment webhook, backups of files).
  const secret = env.SUPABASE_SECRET_KEY ?? env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) add("secretKey.missing", "missing", "SUPABASE_SECRET_KEY is not set: card payments (Chargily) stay off.");
  else if (secret.startsWith("sb_publishable_") || jwtRole(secret) === "anon")
    add("secretKey.swapped", "error", "SUPABASE_SECRET_KEY holds the publishable key: copy the *secret* key from Supabase → Project Settings → API Keys.");
  else add("secretKey.ok", "ok", "Supabase secret key set (server only).");

  // 4. Public address of the site (links in e-mails, payment returns).
  const site = env.NEXT_PUBLIC_SITE_URL;
  if (!site) add("siteUrl.missing", production ? "warning" : "missing", "NEXT_PUBLIC_SITE_URL is not set: e-mail links use the Vercel address.");
  else if (!isHttpsUrl(site, !production)) add("siteUrl.invalid", "error", "NEXT_PUBLIC_SITE_URL must start with https:// (your domain, without a final /).");
  else add("siteUrl.ok", "ok", "Site address set.");

  // 5. Chargily (optional).
  const chargily = env.CHARGILY_SECRET_KEY;
  if (!chargily) add("chargily.missing", "missing", "CHARGILY_SECRET_KEY is not set: card payments are off (bank transfer still works).");
  else if (!/^(test|live)_sk_/.test(chargily)) add("chargily.invalid", "error", "CHARGILY_SECRET_KEY does not look like a Chargily secret key (test_sk_… or live_sk_…).");
  else if (!secret) add("chargily.needsSecret", "warning", "CHARGILY_SECRET_KEY is set but SUPABASE_SECRET_KEY is not: card payments stay off.");
  else if (chargily.startsWith("test_sk_") && production) add("chargily.testInProduction", "warning", "Chargily is in TEST mode: no real money is collected.");
  else if (chargily.startsWith("test_sk_")) add("chargily.test", "ok", "Chargily set (test mode).");
  else add("chargily.live", "ok", "Chargily set (live mode).");

  const required = new Set(["supabaseUrl", "publishableKey"]);
  const errors = items
    .filter((i) => i.state === "error" || (production && i.state === "missing" && required.has(i.id)))
    .map((i) => i.message);
  const warnings = items.filter((i) => i.state === "warning" || (i.state === "missing" && !errors.includes(i.message))).map((i) => i.message);
  return { items, errors, warnings };
}

/** True on the live Vercel deployment (not previews, not local builds). */
export function isProductionDeployment(env: Env): boolean {
  return env.VERCEL_ENV === "production";
}
