import type { EmailOtpType } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import type { NextRequest } from "next/server";
import { routing } from "@/i18n/routing";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/utils";

const OTP_TYPES: EmailOtpType[] = ["signup", "email", "recovery", "email_change", "invite", "magiclink"];

/**
 * Target of every e-mail link (sign-up confirmation, password reset, e-mail change).
 * The one-time token is verified on the server, which then sets the session cookie,
 * so links work even when opened in a different browser or device.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const tokenHash = params.get("token_hash");
  const type = params.get("type") as EmailOtpType | null;

  const cookieLocale = request.cookies.get("NEXT_LOCALE")?.value;
  const prefix =
    cookieLocale && cookieLocale !== routing.defaultLocale && (routing.locales as readonly string[]).includes(cookieLocale)
      ? `/${cookieLocale}`
      : "";

  const fallback = type === "recovery" ? "/reset-password" : type === "email_change" ? "/dashboard/profile" : "/dashboard";
  const next = safeNextPath(params.get("next"), fallback);

  let ok = false;
  if (tokenHash && type && OTP_TYPES.includes(type) && tokenHash.length <= 512) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    ok = !error;
  }
  redirect(ok ? `${prefix}${next}` : `${prefix}/login?error=link_invalid`);
}
