/** Error codes shown to users; each has a translation under "auth.errors.*". */
export type AuthErrorCode =
  | "invalid_credentials"
  | "email_not_confirmed"
  | "user_already_exists"
  | "weak_password"
  | "rate_limited"
  | "registration_closed"
  | "account_suspended"
  | "link_invalid"
  | "session_missing"
  | "invalid_input"
  | "unknown";

/** Maps a Supabase Auth error (code / status / message) to a user-facing code. */
export function mapAuthError(error: { code?: string; status?: number; message?: string } | null | undefined): AuthErrorCode {
  if (!error) return "unknown";
  const code = error.code ?? "";
  const message = (error.message ?? "").toLowerCase();
  switch (code) {
    case "invalid_credentials":
      return "invalid_credentials";
    case "email_not_confirmed":
      return "email_not_confirmed";
    case "user_already_exists":
    case "email_exists":
      return "user_already_exists";
    case "weak_password":
    case "same_password":
      return "weak_password";
    case "over_request_rate_limit":
    case "over_email_send_rate_limit":
    case "over_sms_send_rate_limit":
      return "rate_limited";
    case "signup_disabled":
      return "registration_closed";
    case "session_not_found":
    case "session_expired":
    case "refresh_token_not_found":
      return "session_missing";
    case "otp_expired":
    case "flow_state_expired":
    case "flow_state_not_found":
      return "link_invalid";
    case "validation_failed":
    case "email_address_invalid":
      return "invalid_input";
  }
  if (error.status === 429) return "rate_limited";
  if (message.includes("invalid login credentials")) return "invalid_credentials";
  if (message.includes("email not confirmed")) return "email_not_confirmed";
  if (message.includes("already registered")) return "user_already_exists";
  if (message.includes("auth session missing")) return "session_missing";
  return "unknown";
}
