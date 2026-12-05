#!/usr/bin/env node
/**
 * Fails when anything secret reaches what the browser downloads.
 * Run after `npm run build`:  npm run check:bundle
 *
 * Scans the client bundle (.next/static) and the prerendered pages and RSC
 * payloads (.next/server/app/**\/*.{html,rsc,body,segments}) for:
 *   - the actual value of every server-only secret set in this environment
 *     (SUPABASE_SECRET_KEY, CHARGILY_SECRET_KEY, any *SECRET*, *PASSWORD*…),
 *   - Supabase service-role JWTs and sb_secret_ keys,
 *   - Chargily secret keys, private keys, database URLs with a password.
 * Findings name the file and the kind of secret, never the secret itself.
 */
import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { join, relative } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const nextDir = join(root, ".next");
if (!existsSync(join(nextDir, "BUILD_ID"))) {
  console.error("No production build found: run `npm run build` first.");
  process.exit(2);
}

function* walk(dir, accept) {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) yield* walk(full, accept);
    else if (accept(full)) yield full;
  }
}

const files = [
  ...walk(join(nextDir, "static"), () => true),
  ...walk(join(nextDir, "server", "app"), (f) => /\.(html|rsc|body|segments)$/.test(f) || f.includes(".segments")),
];

// Values of server-only variables present at build time (CI sets the local test keys).
const SECRET_NAME = /(SECRET|PASSWORD|PRIVATE|SERVICE_ROLE|DB_URL|DATABASE_URL|TOKEN)/;
const secretValues = Object.entries(process.env)
  .filter(([name, value]) => !name.startsWith("NEXT_PUBLIC_") && SECRET_NAME.test(name) && value && value.length >= 16)
  .map(([name, value]) => ({ name, value }));

const patterns = [
  { kind: "Supabase secret key (sb_secret_…)", re: /sb_secret_[A-Za-z0-9_-]{10,}/ },
  { kind: "Chargily secret key", re: /\b(?:test|live)_sk_[A-Za-z0-9]{16,}/ },
  { kind: "private key", re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { kind: "database URL with password", re: /postgres(?:ql)?:\/\/[^\s:@/"']+:[^\s@/"']+@/ },
];
const JWT = /eyJ[A-Za-z0-9_-]{8,}\.(eyJ[A-Za-z0-9_-]{8,})\.[A-Za-z0-9_-]{8,}/g;

function jwtRole(payload) {
  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8")).role ?? null;
  } catch {
    return null;
  }
}

const findings = [];
for (const file of files) {
  const text = readFileSync(file, "utf8");
  const where = relative(root, file);
  for (const { name, value } of secretValues) {
    if (text.includes(value)) findings.push(`${where}: value of ${name}`);
  }
  for (const { kind, re } of patterns) {
    if (re.test(text)) findings.push(`${where}: ${kind}`);
  }
  for (const m of text.matchAll(JWT)) {
    const role = jwtRole(m[1]);
    if (role && role !== "anon") findings.push(`${where}: JWT with role "${role}"`);
  }
}

if (findings.length) {
  console.error(`Secrets found in files sent to browsers (${findings.length}):`);
  for (const f of [...new Set(findings)]) console.error(`  - ${f}`);
  process.exit(1);
}
console.log(`Client bundle clean: ${files.length} files checked, ${secretValues.length} secret value(s) from the environment compared.`);
