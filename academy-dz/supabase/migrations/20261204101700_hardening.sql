-- =============================================================================
-- ACADEMY DZ — Migration 18: Hardening
-- Closes gaps found by the phase 8 security audit. Changes privileges only:
-- no table, column or function body changes.
-- =============================================================================

-- 1. Internal functions are executable only where they are needed.
--
-- Migration 01 meant `private` functions to be closed by default with
--   alter default privileges in schema private revoke execute on functions from public;
-- but a per-schema default cannot take back PostgreSQL's global default (EXECUTE
-- to PUBLIC), so every private function stayed callable by any role. The schema
-- is not exposed through the Data API, so this was not reachable from the site,
-- but internal helpers such as fulfil_payment or award_points must not rely on
-- that alone. Close them all, then grant back exactly the ones that RLS policies
-- and invoker functions evaluate as the signed-in (or anonymous) user.
-- Trigger functions need no grant: EXECUTE is checked when a trigger is created,
-- not when it fires. SECURITY DEFINER functions call these as their owner.
revoke execute on all functions in schema private from public, anon, authenticated;

-- Storage policies (owner folder) and the question editor's id parsing.
grant execute on function private.try_uuid(text) to anon, authenticated;
grant execute on function private.object_owner_id(text) to anon, authenticated, service_role;
-- Report policies on comments and messages.
grant execute on function private.can_report_comment(uuid) to authenticated, service_role;
grant execute on function private.can_report_message(uuid) to authenticated, service_role;
grant execute on function private.is_message_reported(uuid) to authenticated, service_role;

-- New private functions still get PostgreSQL's global default (EXECUTE to PUBLIC):
-- every later migration must revoke it, and tests/db/hardening.test.ts fails CI
-- when a private function is callable by anon or authenticated without being
-- on its short allow-list.

-- 2. The rate-limit counters are only touched by SECURITY DEFINER functions
--    (as their owner, who bypasses RLS). Enable RLS with no policy so that no
--    other role can ever read or change them, even if the schema were exposed.
alter table private.rate_limits enable row level security;

notify pgrst, 'reload schema';
