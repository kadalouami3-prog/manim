-- =============================================================================
-- Sign-up guards: the "registration.open" and "teachers.applications_open"
-- platform settings are enforced by the database, so they cannot be bypassed by
-- calling the Auth API directly. Accounts created by an administrator through
-- the server-side admin API (app_metadata.created_by_admin = true, which public
-- sign-up cannot set) are always allowed.
-- =============================================================================

create or replace function private.setting_enabled(_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select value = 'true'::jsonb from public.platform_settings where key = _key), true);
$$;

-- GoTrue writes app_metadata (e.g. created_by_admin) after the initial INSERT,
-- inside the same transaction, so the policy is checked at COMMIT time by a
-- deferred constraint trigger that reads the final row.
create or replace function private.enforce_signup_policy()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _user auth.users%rowtype;
begin
  select * into _user from auth.users where id = new.id;
  if not found then
    return null;
  end if;
  if coalesce(_user.raw_app_meta_data ->> 'created_by_admin', 'false') = 'true' then
    return null;
  end if;
  if not private.setting_enabled('registration.open') then
    raise exception 'registration_closed' using errcode = 'P0001';
  end if;
  if coalesce(_user.raw_user_meta_data ->> 'account_type', 'student') = 'teacher'
     and not private.setting_enabled('teachers.applications_open') then
    raise exception 'teacher_applications_closed' using errcode = 'P0001';
  end if;
  return null;
end;
$$;

create constraint trigger enforce_signup_policy
  after insert on auth.users
  deferrable initially deferred
  for each row execute function private.enforce_signup_policy();
