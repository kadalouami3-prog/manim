-- =============================================================================
-- ACADEMY DZ — Migration 04: Subscription plans and subscriptions
-- Prices are configured by administrators; no plan is created here.
-- =============================================================================

create table public.subscription_plans (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9_-]{2,40}$'),
  name_ar text not null check (char_length(name_ar) between 2 and 120),
  name_fr text check (char_length(name_fr) <= 120),
  name_en text check (char_length(name_en) <= 120),
  description_ar text check (char_length(description_ar) <= 2000),
  description_fr text check (char_length(description_fr) <= 2000),
  description_en text check (char_length(description_en) <= 2000),
  billing_interval public.billing_interval not null,
  duration_days smallint not null check (duration_days between 1 and 400),
  price_dzd integer not null check (price_dzd between 0 and 1000000),
  -- Scope: null/null = every level. A cycle or a single level narrows access.
  cycle public.education_cycle,
  level_id uuid references public.levels (id) on delete restrict,
  is_active boolean not null default true,
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger subscription_plans_set_updated_at before update on public.subscription_plans
  for each row execute function public.set_updated_at();
create trigger audit_subscription_plans after insert or update or delete on public.subscription_plans
  for each row execute function private.audit_row_change('id');

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  plan_id uuid not null references public.subscription_plans (id) on delete restrict,
  status public.subscription_status not null default 'pending',
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  payment_id uuid, -- FK added with the payments table (migration 08)
  granted_by uuid references public.profiles (id) on delete set null,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index subscriptions_user_active_idx on public.subscriptions (user_id, status, ends_at desc);
create index subscriptions_plan_idx on public.subscriptions (plan_id);
create trigger subscriptions_set_updated_at before update on public.subscriptions
  for each row execute function public.set_updated_at();
create trigger audit_subscriptions after insert or update or delete on public.subscriptions
  for each row execute function private.audit_row_change('id');

-- True when the caller holds an active subscription that covers the level.
create or replace function public.has_active_subscription(_level_id uuid default null)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.subscriptions s
    join public.subscription_plans p on p.id = s.plan_id
    join public.profiles pr on pr.id = s.user_id and pr.status = 'active'
    left join public.levels l on l.id = _level_id
    where s.user_id = (select auth.uid())
      and s.status = 'active'
      and s.starts_at <= now()
      and s.ends_at > now()
      and (p.level_id is null or p.level_id = _level_id)
      and (p.cycle is null or p.cycle = l.cycle)
  );
$$;
revoke execute on function public.has_active_subscription(uuid) from public;
grant execute on function public.has_active_subscription(uuid) to anon, authenticated, service_role;

alter table public.subscription_plans enable row level security;
alter table public.subscriptions enable row level security;
revoke all on public.subscription_plans, public.subscriptions from anon, authenticated;

grant select on public.subscription_plans to anon, authenticated;
grant insert, update, delete on public.subscription_plans to authenticated;
create policy subscription_plans_read on public.subscription_plans for select to anon, authenticated
  using (is_active or public.has_permission('billing.manage'));
create policy subscription_plans_write on public.subscription_plans for all to authenticated
  using (public.has_permission('billing.manage'))
  with check (public.has_permission('billing.manage'));

-- Subscriptions are created only by privileged functions (payment verification,
-- admin grants). Clients can read their own.
grant select on public.subscriptions to authenticated;
create policy subscriptions_select on public.subscriptions for select to authenticated
  using (user_id = (select auth.uid()) or public.has_permission('payments.view'));
