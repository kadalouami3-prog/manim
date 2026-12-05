import "server-only";
import { chargilyConfig } from "@/lib/chargily";
import { hasAdminCredentials } from "@/lib/supabase/admin";

/** Card payment (CIB / Edahabia) needs the Chargily key and the server secret. */
export function onlinePaymentAvailable(): boolean {
  return Boolean(chargilyConfig()) && hasAdminCredentials();
}

/** Whether a plan covers a level (null scope = every level). */
export function planCovers(plan: { cycle: string | null; level_id: string | null }, level: { id: string; cycle: string } | null | undefined): boolean {
  if (plan.level_id) return plan.level_id === level?.id;
  if (plan.cycle) return plan.cycle === level?.cycle;
  return true;
}
