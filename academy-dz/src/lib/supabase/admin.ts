import "server-only";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { publicEnv } from "@/lib/env";

/**
 * Privileged client (service role / secret key). BYPASSES Row Level Security.
 * Only for server code that has already authorised the caller, e.g. banning a
 * suspended user in Supabase Auth, webhook processing or IP rate limiting.
 * The `server-only` import makes bundling this into browser code a build error.
 */
export function createAdminClient() {
  const secret = process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) {
    throw new Error("SUPABASE_SECRET_KEY is not set (server-only secret; see docs/SETUP.md).");
  }
  return createSupabaseClient(publicEnv().NEXT_PUBLIC_SUPABASE_URL, secret, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function hasAdminCredentials(): boolean {
  return Boolean(process.env.SUPABASE_SECRET_KEY ?? process.env.SUPABASE_SERVICE_ROLE_KEY);
}
