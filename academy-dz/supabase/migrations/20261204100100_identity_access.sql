-- =============================================================================
-- ACADEMY DZ — Migration 02: Identity, roles, permissions, audit, settings
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Reference: Algerian wilayas (editable by administrators)
-- -----------------------------------------------------------------------------
create table public.wilayas (
  code smallint primary key check (code between 1 and 99),
  name_ar text not null check (char_length(name_ar) between 2 and 60),
  name_fr text not null check (char_length(name_fr) between 2 and 60)
);

insert into public.wilayas (code, name_ar, name_fr) values
  (1,'أدرار','Adrar'),(2,'الشلف','Chlef'),(3,'الأغواط','Laghouat'),(4,'أم البواقي','Oum El Bouaghi'),
  (5,'باتنة','Batna'),(6,'بجاية','Béjaïa'),(7,'بسكرة','Biskra'),(8,'بشار','Béchar'),
  (9,'البليدة','Blida'),(10,'البويرة','Bouira'),(11,'تمنراست','Tamanrasset'),(12,'تبسة','Tébessa'),
  (13,'تلمسان','Tlemcen'),(14,'تيارت','Tiaret'),(15,'تيزي وزو','Tizi Ouzou'),(16,'الجزائر','Alger'),
  (17,'الجلفة','Djelfa'),(18,'جيجل','Jijel'),(19,'سطيف','Sétif'),(20,'سعيدة','Saïda'),
  (21,'سكيكدة','Skikda'),(22,'سيدي بلعباس','Sidi Bel Abbès'),(23,'عنابة','Annaba'),(24,'قالمة','Guelma'),
  (25,'قسنطينة','Constantine'),(26,'المدية','Médéa'),(27,'مستغانم','Mostaganem'),(28,'المسيلة','M''Sila'),
  (29,'معسكر','Mascara'),(30,'ورقلة','Ouargla'),(31,'وهران','Oran'),(32,'البيض','El Bayadh'),
  (33,'إليزي','Illizi'),(34,'برج بوعريريج','Bordj Bou Arréridj'),(35,'بومرداس','Boumerdès'),(36,'الطارف','El Tarf'),
  (37,'تندوف','Tindouf'),(38,'تيسمسيلت','Tissemsilt'),(39,'الوادي','El Oued'),(40,'خنشلة','Khenchela'),
  (41,'سوق أهراس','Souk Ahras'),(42,'تيبازة','Tipaza'),(43,'ميلة','Mila'),(44,'عين الدفلى','Aïn Defla'),
  (45,'النعامة','Naâma'),(46,'عين تموشنت','Aïn Témouchent'),(47,'غرداية','Ghardaïa'),(48,'غليزان','Relizane'),
  (49,'تيميمون','Timimoun'),(50,'برج باجي مختار','Bordj Badji Mokhtar'),(51,'أولاد جلال','Ouled Djellal'),(52,'بني عباس','Béni Abbès'),
  (53,'عين صالح','In Salah'),(54,'عين قزام','In Guezzam'),(55,'تقرت','Touggourt'),(56,'جانت','Djanet'),
  (57,'المغير','El M''Ghair'),(58,'المنيعة','El Meniaa');

-- -----------------------------------------------------------------------------
-- Profiles (one per auth user; created by trigger in migration 03)
-- -----------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text not null default '' check (char_length(full_name) <= 120),
  email text,
  avatar_path text check (char_length(avatar_path) <= 300),
  phone text check (phone is null or phone ~ '^\+?[0-9]{9,15}$'),
  wilaya_code smallint references public.wilayas (code) on delete set null,
  preferred_locale text not null default 'ar' check (preferred_locale in ('ar', 'fr', 'en')),
  status public.account_status not null default 'active',
  status_reason text check (char_length(status_reason) <= 500),
  status_changed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_status_idx on public.profiles (status);
create index profiles_created_at_idx on public.profiles (created_at desc);
create index profiles_full_name_trgm_idx on public.profiles using gin (full_name extensions.gin_trgm_ops);
create index profiles_email_trgm_idx on public.profiles using gin (email extensions.gin_trgm_ops);
create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Roles & permissions (RBAC)
-- -----------------------------------------------------------------------------
create table public.user_roles (
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.app_role not null,
  granted_by uuid references public.profiles (id) on delete set null,
  granted_at timestamptz not null default now(),
  primary key (user_id, role)
);
create index user_roles_role_idx on public.user_roles (role);

create table public.permissions (
  code text primary key check (code ~ '^[a-z_]+\.[a-z_]+$'),
  description text not null
);

create table public.role_permissions (
  role public.app_role not null,
  permission text not null references public.permissions (code) on delete cascade,
  primary key (role, permission)
);

insert into public.permissions (code, description) values
  ('users.view',            'View user accounts and profiles'),
  ('users.manage',          'Suspend/activate accounts and change roles'),
  ('teachers.approve',      'Review and approve teacher applications'),
  ('curriculum.manage',     'Edit levels, streams, subjects and chapters'),
  ('courses.create',        'Create and manage own courses'),
  ('courses.manage_all',    'Edit any course and its content'),
  ('courses.review',        'Approve or reject submitted content'),
  ('content.moderate',      'Moderate comments, discussions and reports'),
  ('exams.manage_all',      'Manage any exercise, question or exam'),
  ('live.create',           'Schedule live classes'),
  ('announcements.platform','Publish platform-wide announcements'),
  ('payments.view',         'View payments and invoices'),
  ('payments.verify',       'Verify manual payments'),
  ('billing.manage',        'Manage plans, discount codes and promotions'),
  ('settings.manage',       'Change platform settings'),
  ('analytics.view',        'View analytics and reports'),
  ('audit.view',            'View the audit log');

-- super_admin implicitly holds every permission (see has_permission).
insert into public.role_permissions (role, permission) values
  ('content_manager', 'users.view'),
  ('content_manager', 'curriculum.manage'),
  ('content_manager', 'courses.manage_all'),
  ('content_manager', 'courses.review'),
  ('content_manager', 'content.moderate'),
  ('content_manager', 'exams.manage_all'),
  ('content_manager', 'analytics.view'),
  ('teacher', 'courses.create'),
  ('teacher', 'live.create');

-- -----------------------------------------------------------------------------
-- Authorisation helpers. SECURITY DEFINER so they can read role tables
-- regardless of the caller's RLS, STABLE so Postgres caches them per statement.
-- Suspended accounts lose every role-based privilege immediately.
-- -----------------------------------------------------------------------------
create or replace function public.has_role(_role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.profiles p on p.id = ur.user_id
    where ur.user_id = (select auth.uid())
      and ur.role = _role
      and p.status = 'active'
  );
$$;

create or replace function public.has_permission(_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.profiles p on p.id = ur.user_id
    left join public.role_permissions rp on rp.role = ur.role and rp.permission = _permission
    where ur.user_id = (select auth.uid())
      and p.status = 'active'
      and (ur.role = 'super_admin' or rp.permission is not null)
  );
$$;

create or replace function public.my_roles()
returns public.app_role[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(ur.role order by ur.role), '{}')
  from public.user_roles ur
  join public.profiles p on p.id = ur.user_id
  where ur.user_id = (select auth.uid()) and p.status = 'active';
$$;

create or replace function public.my_permissions()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when exists (
      select 1 from public.user_roles ur join public.profiles p on p.id = ur.user_id
      where ur.user_id = (select auth.uid()) and ur.role = 'super_admin' and p.status = 'active'
    ) then (select array_agg(code order by code) from public.permissions)
    else coalesce((
      select array_agg(distinct rp.permission order by rp.permission)
      from public.user_roles ur
      join public.profiles p on p.id = ur.user_id
      join public.role_permissions rp on rp.role = ur.role
      where ur.user_id = (select auth.uid()) and p.status = 'active'
    ), '{}')
  end;
$$;

revoke execute on function public.has_role(public.app_role) from public;
revoke execute on function public.has_permission(text) from public;
revoke execute on function public.my_roles() from public;
revoke execute on function public.my_permissions() from public;
grant execute on function public.has_role(public.app_role) to anon, authenticated, service_role;
grant execute on function public.has_permission(text) to anon, authenticated, service_role;
grant execute on function public.my_roles() to authenticated, service_role;
grant execute on function public.my_permissions() to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Audit log (append-only; written by triggers and privileged functions)
-- -----------------------------------------------------------------------------
create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null check (char_length(action) <= 64),
  entity_type text not null check (char_length(entity_type) <= 64),
  entity_id text,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_created_at_idx on public.audit_logs (created_at desc);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);
create index audit_logs_actor_idx on public.audit_logs (actor_id);

-- Generic row-change auditor. TG_ARGV[0] names the column used as entity id.
create or replace function private.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _row jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  _key text := coalesce(tg_argv[0], 'id');
begin
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, old_data, new_data)
  values (
    (select auth.uid()),
    lower(tg_op),
    tg_table_name,
    _row ->> _key,
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return coalesce(new, old);
end;
$$;

-- Explicit audit entries from privileged functions.
create or replace function private.write_audit(
  _action text, _entity_type text, _entity_id text, _details jsonb default null
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, new_data)
  values ((select auth.uid()), _action, _entity_type, _entity_id, _details);
$$;

create trigger audit_user_roles
  after insert or delete on public.user_roles
  for each row execute function private.audit_row_change('user_id');

create trigger audit_profiles_status
  after update of status on public.profiles
  for each row when (old.status is distinct from new.status)
  execute function private.audit_row_change('id');

-- -----------------------------------------------------------------------------
-- Role-grant guard: prevents privilege escalation and admin lock-out.
-- Calls without a JWT (SQL editor, migrations, service role) are "system".
-- -----------------------------------------------------------------------------
create or replace function private.guard_user_roles()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _actor uuid := (select auth.uid());
begin
  if tg_op = 'INSERT' then
    if new.role = 'super_admin' and _actor is not null and not public.has_role('super_admin') then
      raise exception 'Only a super admin can grant the super_admin role' using errcode = '42501';
    end if;
    new.granted_by := coalesce(new.granted_by, _actor);
    return new;
  end if;

  -- DELETE
  if old.role = 'super_admin' then
    if _actor is not null and not public.has_role('super_admin') then
      raise exception 'Only a super admin can revoke the super_admin role' using errcode = '42501';
    end if;
    if not exists (
      select 1 from public.user_roles
      where role = 'super_admin' and user_id <> old.user_id
    ) then
      raise exception 'Cannot remove the last super admin' using errcode = '42501';
    end if;
  end if;
  return old;
end;
$$;

create trigger user_roles_guard
  before insert or delete on public.user_roles
  for each row execute function private.guard_user_roles();

-- -----------------------------------------------------------------------------
-- Platform settings (key/value, editable from the admin dashboard)
-- -----------------------------------------------------------------------------
create table public.platform_settings (
  key text primary key check (key ~ '^[a-z0-9_]+(\.[a-z0-9_]+)*$' and char_length(key) <= 100),
  value jsonb not null,
  is_public boolean not null default false,
  description text,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);
create trigger platform_settings_set_updated_at before update on public.platform_settings
  for each row execute function public.set_updated_at();
create trigger audit_platform_settings
  after insert or update or delete on public.platform_settings
  for each row execute function private.audit_row_change('key');

insert into public.platform_settings (key, value, is_public, description) values
  ('site.name', '"ACADEMY DZ"', true, 'Platform display name'),
  ('registration.open', 'true', true, 'Allow new student registrations'),
  ('teachers.applications_open', 'true', true, 'Allow teacher applications'),
  ('content.require_review', 'true', false, 'Courses must be approved by a content manager before publishing'),
  ('payments.bank_transfer_instructions', 'null', true, 'Instructions (CCP / BaridiMob account) shown to users paying by transfer'),
  ('support.contact_email', 'null', true, 'Public support email address');

-- -----------------------------------------------------------------------------
-- Rate limiting (fixed window counters, stored privately)
-- -----------------------------------------------------------------------------
create table private.rate_limits (
  bucket text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (bucket, window_start)
);

create or replace function private.consume_rate_limit(_bucket text, _max_hits integer, _window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  _window timestamptz;
  _hits integer;
begin
  if _max_hits < 1 or _max_hits > 100000 or _window_seconds < 1 or _window_seconds > 86400 then
    raise exception 'Invalid rate limit parameters' using errcode = '22023';
  end if;
  _window := to_timestamp(floor(extract(epoch from now()) / _window_seconds) * _window_seconds);
  insert into private.rate_limits as rl (bucket, window_start, hits)
  values (_bucket, _window, 1)
  on conflict (bucket, window_start) do update set hits = rl.hits + 1
  returning hits into _hits;
  -- Opportunistic cleanup of stale windows.
  if random() < 0.01 then
    delete from private.rate_limits where window_start < now() - interval '1 day';
  end if;
  return _hits <= _max_hits;
end;
$$;

-- For signed-in users: the bucket is always scoped to the caller.
create or replace function public.check_rate_limit(_action text, _max_hits integer, _window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := (select auth.uid());
begin
  if _uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if _action !~ '^[a-z0-9_.:-]{1,64}$' then
    raise exception 'Invalid action name' using errcode = '22023';
  end if;
  return private.consume_rate_limit('user:' || _uid::text || ':' || _action, _max_hits, _window_seconds);
end;
$$;

-- For server code only (e.g. per-IP limits on anonymous endpoints).
create or replace function public.check_rate_limit_key(_key text, _max_hits integer, _window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if char_length(_key) > 200 then
    raise exception 'Invalid key' using errcode = '22023';
  end if;
  return private.consume_rate_limit('key:' || _key, _max_hits, _window_seconds);
end;
$$;

revoke execute on function public.check_rate_limit(text, integer, integer) from public, anon;
grant execute on function public.check_rate_limit(text, integer, integer) to authenticated, service_role;
revoke execute on function public.check_rate_limit_key(text, integer, integer) from public, anon, authenticated;
grant execute on function public.check_rate_limit_key(text, integer, integer) to service_role;

-- -----------------------------------------------------------------------------
-- Administrative functions
-- -----------------------------------------------------------------------------
create or replace function public.admin_set_user_status(
  _user_id uuid, _status public.account_status, _reason text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_permission('users.manage') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if _user_id = (select auth.uid()) then
    raise exception 'You cannot change the status of your own account' using errcode = '42501';
  end if;
  if exists (select 1 from public.user_roles where user_id = _user_id and role = 'super_admin')
     and not public.has_role('super_admin') then
    raise exception 'Only a super admin can change another super admin' using errcode = '42501';
  end if;
  update public.profiles
     set status = _status,
         status_reason = case when _status = 'suspended' then left(_reason, 500) else null end,
         status_changed_at = now()
   where id = _user_id;
  if not found then
    raise exception 'User not found' using errcode = 'P0002';
  end if;
end;
$$;
revoke execute on function public.admin_set_user_status(uuid, public.account_status, text) from public, anon;
grant execute on function public.admin_set_user_status(uuid, public.account_status, text) to authenticated, service_role;

-- One-time bootstrap of the first super admin. Callable only from the SQL
-- editor / service role, and only while no super admin exists.
create or replace function public.bootstrap_super_admin(_email text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid;
begin
  if exists (select 1 from public.user_roles where role = 'super_admin') then
    raise exception 'A super admin already exists; use the admin dashboard to grant roles';
  end if;
  select id into _uid from auth.users where lower(email) = lower(trim(_email));
  if _uid is null then
    raise exception 'No registered user with email %', _email;
  end if;
  insert into public.user_roles (user_id, role) values (_uid, 'super_admin')
  on conflict do nothing;
  return _uid;
end;
$$;
revoke execute on function public.bootstrap_super_admin(text) from public, anon, authenticated;
grant execute on function public.bootstrap_super_admin(text) to service_role;

-- -----------------------------------------------------------------------------
-- Row Level Security & privileges
-- -----------------------------------------------------------------------------
alter table public.wilayas enable row level security;
alter table public.profiles enable row level security;
alter table public.user_roles enable row level security;
alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;
alter table public.audit_logs enable row level security;
alter table public.platform_settings enable row level security;

revoke all on public.wilayas, public.profiles, public.user_roles, public.permissions,
  public.role_permissions, public.audit_logs, public.platform_settings from anon, authenticated;

-- wilayas: public reference data
grant select on public.wilayas to anon, authenticated;
grant insert, update, delete on public.wilayas to authenticated;
create policy wilayas_read on public.wilayas for select to anon, authenticated using (true);
create policy wilayas_write on public.wilayas for all to authenticated
  using (public.has_permission('settings.manage'))
  with check (public.has_permission('settings.manage'));

-- profiles: owner and staff; users may only edit safe columns of their own row
grant select on public.profiles to authenticated;
grant update (full_name, avatar_path, phone, wilaya_code, preferred_locale) on public.profiles to authenticated;
create policy profiles_select on public.profiles for select to authenticated
  using (id = (select auth.uid()) or public.has_permission('users.view'));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- user_roles
grant select, insert, delete on public.user_roles to authenticated;
create policy user_roles_select on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()) or public.has_permission('users.view'));
create policy user_roles_insert on public.user_roles for insert to authenticated
  with check (public.has_permission('users.manage'));
create policy user_roles_delete on public.user_roles for delete to authenticated
  using (public.has_permission('users.manage'));

-- permissions & role_permissions: readable by signed-in users, editable by super admins
grant select on public.permissions, public.role_permissions to authenticated;
grant insert, update, delete on public.role_permissions to authenticated;
create policy permissions_read on public.permissions for select to authenticated using (true);
create policy role_permissions_read on public.role_permissions for select to authenticated using (true);
create policy role_permissions_write on public.role_permissions for all to authenticated
  using (public.has_role('super_admin'))
  with check (public.has_role('super_admin') and role <> 'super_admin');

-- audit_logs: read-only for auditors; no client writes at all
grant select on public.audit_logs to authenticated;
create policy audit_logs_select on public.audit_logs for select to authenticated
  using (public.has_permission('audit.view'));

-- platform_settings
grant select on public.platform_settings to anon, authenticated;
grant insert, update, delete on public.platform_settings to authenticated;
create policy platform_settings_read on public.platform_settings for select to anon, authenticated
  using (is_public or public.has_permission('settings.manage'));
create policy platform_settings_write on public.platform_settings for all to authenticated
  using (public.has_permission('settings.manage'))
  with check (public.has_permission('settings.manage'));
