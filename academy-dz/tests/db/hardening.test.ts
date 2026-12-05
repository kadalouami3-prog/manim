/**
 * Schema-wide guards. They do not test one feature: they read the catalogue and
 * fail when any table or function (including ones added later) breaks a rule.
 * Each failure message names the objects to fix.
 */
import { describe, expect, it } from "vitest";
import { anon, sql } from "./helpers";

const APP_SCHEMAS = ["public", "private"];

describe("database hardening guards", () => {
  it("every table has Row Level Security enabled", async () => {
    const rows = await sql<{ name: string }>(
      `select n.nspname || '.' || c.relname as name
         from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where c.relkind in ('r', 'p') and n.nspname = any($1) and not c.relrowsecurity
        order by 1`,
      [APP_SCHEMAS],
    );
    expect(rows.map((r) => r.name), "enable row level security on these tables").toEqual([]);
  });

  it("every SECURITY DEFINER function pins its search_path", async () => {
    const rows = await sql<{ name: string }>(
      `select n.nspname || '.' || p.proname as name
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = any($1) and p.prosecdef
          and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')
        order by 1`,
      [APP_SCHEMAS],
    );
    expect(rows.map((r) => r.name), "add `set search_path = ''` to these functions").toEqual([]);
  });

  it("anonymous visitors cannot write to any table, and nobody can truncate", async () => {
    const rows = await sql<{ grant: string }>(
      `select grantee || ' ' || privilege_type || ' ' || table_schema || '.' || table_name as grant
         from information_schema.role_table_grants
        where table_schema = any($1)
          and ((grantee = 'anon' and privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE'))
            or (grantee = 'authenticated' and privilege_type = 'TRUNCATE'))
        order by 1`,
      [APP_SCHEMAS],
    );
    expect(rows.map((r) => r.grant), "revoke these privileges").toEqual([]);
  });

  it("internal tables are not granted to API roles", async () => {
    const rows = await sql<{ grant: string }>(
      `select grantee || ' ' || privilege_type || ' private.' || table_name as grant
         from information_schema.role_table_grants
        where table_schema = 'private' and grantee in ('anon', 'authenticated')`,
    );
    expect(rows.map((r) => r.grant)).toEqual([]);
  });

  it("internal functions are callable by API roles only when an RLS policy needs them", async () => {
    // Evaluated inside policies (or invoker functions those policies call) as the user.
    const allowed = ["can_report_comment", "can_report_message", "is_message_reported", "object_owner_id", "try_uuid"];
    const rows = await sql<{ name: string }>(
      `select distinct p.proname as name
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'private'
          and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))
        order by 1`,
    );
    const unexpected = rows.map((r) => r.name).filter((name) => !allowed.includes(name));
    expect(unexpected, "add `revoke execute on function private.<name>(…) from public, anon, authenticated`").toEqual([]);
  });

  it("anonymous visitors reach only the read-only helper functions in public", async () => {
    // Predicates about the caller used by RLS on public pages (catalogue, lessons).
    // Each answers for auth.uid(), so an anonymous caller just gets "no".
    const allowed = [
      "attempt_is_open",
      "attempt_review_released",
      "can_access_course",
      "can_manage_course",
      "can_manage_exam",
      "can_manage_live",
      "can_take_exam",
      "can_view_exercise",
      "can_view_exercise_solution",
      "can_view_lesson_content",
      "check_math_expression",
      "has_active_subscription",
      "has_permission",
      "has_role",
      "is_conversation_participant",
      "is_teacher_of_student",
      "my_permissions",
      "my_roles",
    ];
    const rows = await sql<{ name: string }>(
      `select p.proname as name
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute')
        order by 1`,
    );
    const unexpected = rows.map((r) => r.name).filter((name) => !allowed.includes(name));
    expect(unexpected, "revoke execute from anon (and public) on these SECURITY DEFINER functions").toEqual([]);
  });

  it("views run with the caller's rights, so RLS still applies", async () => {
    const rows = await sql<{ name: string }>(
      `select c.relname as name
         from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind in ('v', 'm')
          and not coalesce(c.reloptions @> array['security_invoker=true'], false)`,
    );
    expect(rows.map((r) => r.name), "create these views `with (security_invoker = true)`").toEqual([]);
  });

  it("only avatars and course covers are public storage buckets", async () => {
    const rows = await sql<{ id: string }>(`select id from storage.buckets where public order by id`);
    expect(rows.map((r) => r.id)).toEqual(["avatars", "course-covers"]);
  });

  it("the internal schema is not reachable through the Data API", async () => {
    const { error } = await anon().schema("private" as "public").from("rate_limits").select("*").limit(1);
    expect(error).not.toBeNull();
    const { error: rpcError } = await anon().schema("private" as "public").rpc("award_points" as never, {} as never);
    expect(rpcError).not.toBeNull();
  });
});
