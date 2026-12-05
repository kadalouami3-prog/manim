-- =============================================================================
-- ACADEMY DZ — Migration 20: Platform status for the super administrator
-- Phase 9. One read-only summary for the "platform status" page: which
-- migration the database is at, storage buckets, and what is still missing
-- before launch (chapters, plans, payment instructions…). Counts only, no
-- personal data.
-- =============================================================================

create or replace function public.system_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _last text;
  _count int;
  _setting jsonb;
begin
  if not public.has_role('super_admin') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  -- The history table exists when migrations were applied by the Supabase CLI,
  -- the GitHub workflow or the one-file setup; not on a database built otherwise.
  begin
    select max(version), count(*) into _last, _count from supabase_migrations.schema_migrations;
  exception when undefined_table or insufficient_privilege then
    _last := null;
    _count := null;
  end;

  select jsonb_object_agg(key, value) into _setting from public.platform_settings;

  return jsonb_build_object(
    'last_migration', _last,
    'migrations', _count,
    'server_version', current_setting('server_version'),
    'database_bytes', pg_database_size(current_database()),
    'buckets', (select coalesce(jsonb_agg(b.id order by b.id), '[]'::jsonb) from storage.buckets b),
    'counts', jsonb_build_object(
      'levels', (select count(*) from public.levels),
      'subjects', (select count(*) from public.subjects),
      'chapters', (select count(*) from public.chapters),
      'published_courses', (select count(*) from public.courses where status = 'published'),
      'active_plans', (select count(*) from public.subscription_plans where is_active),
      'super_admins', (select count(*) from public.user_roles where role = 'super_admin'),
      'teachers', (select count(*) from public.user_roles where role = 'teacher'),
      'students', (select count(*) from public.user_roles where role = 'student')
    ),
    'settings', jsonb_build_object(
      'registration_open', coalesce(_setting -> 'registration.open' = 'true'::jsonb, true),
      'teacher_applications_open', coalesce(_setting -> 'teachers.applications_open' = 'true'::jsonb, true),
      'support_email', coalesce(nullif(_setting ->> 'support.contact_email', '') is not null, false),
      'bank_transfer', coalesce(nullif(btrim(_setting ->> 'payments.bank_transfer_instructions'), '') is not null, false)
    )
  );
end;
$$;

revoke all on function public.system_status() from public, anon;
grant execute on function public.system_status() to authenticated, service_role;

notify pgrst, 'reload schema';
