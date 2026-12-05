-- =============================================================================
-- ACADEMY DZ — Migration 08: Payments, invoices, discount codes
--
-- Rules:
--  * Prices and discounts are always computed in the database, never trusted
--    from the client.
--  * A payment becomes 'paid' only through (a) an administrator verifying a
--    manual transfer, or (b) a provider webhook processed by server code with
--    the service role after signature verification. Nothing simulates success.
--  * Fulfilment (subscription / enrollment / invoice) is atomic with 'paid'.
-- =============================================================================

create table public.discount_codes (
  id uuid primary key default gen_random_uuid(),
  code text not null check (code ~ '^[A-Z0-9_-]{3,32}$'),
  description text check (char_length(description) <= 500),
  discount_type public.discount_type not null,
  value integer not null check (value > 0),
  applies_to text not null default 'all' check (applies_to in ('all', 'subscription', 'course')),
  plan_id uuid references public.subscription_plans (id) on delete cascade,
  course_id uuid references public.courses (id) on delete cascade,
  max_redemptions integer check (max_redemptions > 0),
  per_user_limit integer not null default 1 check (per_user_limit > 0),
  valid_from timestamptz,
  valid_until timestamptz,
  is_active boolean not null default true,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (discount_type <> 'percent' or value <= 100),
  check (valid_until is null or valid_from is null or valid_until > valid_from)
);
create unique index discount_codes_code_idx on public.discount_codes (upper(code));
create trigger discount_codes_set_updated_at before update on public.discount_codes for each row execute function public.set_updated_at();
create trigger audit_discount_codes after insert or update or delete on public.discount_codes
  for each row execute function private.audit_row_change('id');

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete restrict,
  purpose public.payment_purpose not null,
  plan_id uuid references public.subscription_plans (id) on delete restrict,
  course_id uuid references public.courses (id) on delete restrict,
  amount_dzd integer not null check (amount_dzd >= 0),
  discount_code_id uuid references public.discount_codes (id) on delete set null,
  discount_dzd integer not null default 0 check (discount_dzd >= 0),
  total_dzd integer not null check (total_dzd >= 0),
  method public.payment_method not null,
  provider public.payment_provider not null,
  provider_reference text check (char_length(provider_reference) <= 200),
  status public.payment_status not null default 'pending',
  receipt_path text check (char_length(receipt_path) <= 500),
  payer_note text check (char_length(payer_note) <= 1000),
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  review_note text check (char_length(review_note) <= 1000),
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((purpose = 'subscription' and plan_id is not null and course_id is null)
      or (purpose = 'course' and course_id is not null and plan_id is null)),
  check (total_dzd = amount_dzd - discount_dzd),
  check ((status = 'paid') = (paid_at is not null) or status = 'refunded')
);
create index payments_user_idx on public.payments (user_id, created_at desc);
create index payments_status_idx on public.payments (status, created_at);
create unique index payments_provider_ref_idx on public.payments (provider, provider_reference) where provider_reference is not null;
create trigger payments_set_updated_at before update on public.payments for each row execute function public.set_updated_at();
create trigger audit_payments after insert or update on public.payments
  for each row execute function private.audit_row_change('id');

alter table public.subscriptions
  add constraint subscriptions_payment_fk foreign key (payment_id) references public.payments (id) on delete set null;
create unique index subscriptions_payment_idx on public.subscriptions (payment_id) where payment_id is not null;

create table public.discount_redemptions (
  id uuid primary key default gen_random_uuid(),
  discount_code_id uuid not null references public.discount_codes (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  payment_id uuid not null unique references public.payments (id) on delete cascade,
  redeemed_at timestamptz not null default now()
);
create index discount_redemptions_code_idx on public.discount_redemptions (discount_code_id, user_id);

create sequence private.invoice_number_seq;

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null unique references public.payments (id) on delete restrict,
  invoice_number text not null unique,
  issued_at timestamptz not null default now(),
  billed_name text not null,
  billed_email text,
  description text not null,
  subtotal_dzd integer not null,
  discount_dzd integer not null default 0,
  total_dzd integer not null
);

-- Raw provider callbacks, kept for idempotency and auditing.
create table public.payment_events (
  id bigint generated always as identity primary key,
  provider public.payment_provider not null,
  event_id text,
  event_type text not null,
  payment_id uuid references public.payments (id) on delete set null,
  signature_valid boolean not null,
  payload jsonb not null,
  received_at timestamptz not null default now()
);
create unique index payment_events_once on public.payment_events (provider, event_id) where event_id is not null;

-- -----------------------------------------------------------------------------
-- Pricing
-- -----------------------------------------------------------------------------
create or replace function private.resolve_price(
  _purpose public.payment_purpose, _plan_id uuid, _course_id uuid, _discount_code text, _user_id uuid,
  out amount_dzd integer, out discount_code_id uuid, out discount_dzd integer, out description text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _code public.discount_codes%rowtype;
  _used integer;
begin
  if _purpose = 'subscription' then
    select p.price_dzd, p.name_ar into amount_dzd, description
    from public.subscription_plans p where p.id = _plan_id and p.is_active;
    if not found then
      raise exception 'Plan not available' using errcode = 'P0002';
    end if;
  else
    select c.price_dzd, c.title into amount_dzd, description
    from public.courses c
    where c.id = _course_id and c.status = 'published' and c.access_type = 'premium' and c.price_dzd is not null;
    if not found then
      raise exception 'Course is not available for purchase' using errcode = 'P0002';
    end if;
  end if;

  discount_dzd := 0;
  if nullif(trim(_discount_code), '') is not null then
    select * into _code from public.discount_codes d
    where upper(d.code) = upper(trim(_discount_code)) and d.is_active
      and (d.valid_from is null or d.valid_from <= now())
      and (d.valid_until is null or d.valid_until > now())
      and (d.applies_to = 'all' or d.applies_to = _purpose::text)
      and (d.plan_id is null or d.plan_id = _plan_id)
      and (d.course_id is null or d.course_id = _course_id);
    if not found then
      raise exception 'Invalid or expired discount code' using errcode = '22023';
    end if;
    if _code.max_redemptions is not null
       and (select count(*) from public.discount_redemptions r where r.discount_code_id = _code.id) >= _code.max_redemptions then
      raise exception 'Discount code fully redeemed' using errcode = '22023';
    end if;
    select count(*) into _used from public.discount_redemptions r where r.discount_code_id = _code.id and r.user_id = _user_id;
    if _used >= _code.per_user_limit then
      raise exception 'Discount code already used' using errcode = '22023';
    end if;
    discount_code_id := _code.id;
    discount_dzd := case _code.discount_type
      when 'percent' then floor(amount_dzd * _code.value / 100.0)::integer
      else least(_code.value, amount_dzd)
    end;
  end if;
end;
$$;

create or replace function public.preview_price(
  _purpose public.payment_purpose, _plan_id uuid default null, _course_id uuid default null, _discount_code text default null
)
returns table (amount_dzd integer, discount_dzd integer, total_dzd integer, description text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _p record;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  select * into _p from private.resolve_price(_purpose, _plan_id, _course_id, _discount_code, (select auth.uid()));
  return query select _p.amount_dzd, _p.discount_dzd, _p.amount_dzd - _p.discount_dzd, _p.description;
end;
$$;

-- -----------------------------------------------------------------------------
-- Payment lifecycle
-- -----------------------------------------------------------------------------
create or replace function public.create_payment_request(
  _purpose public.payment_purpose,
  _method public.payment_method,
  _plan_id uuid default null,
  _course_id uuid default null,
  _discount_code text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := (select auth.uid());
  _p record;
  _id uuid;
begin
  if _uid is null or not exists (select 1 from public.profiles where id = _uid and status = 'active') then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if not public.check_rate_limit('payment.create', 10, 3600) then
    raise exception 'Too many payment requests, try again later' using errcode = '54000';
  end if;
  if _purpose = 'subscription' then _course_id := null; else _plan_id := null; end if;

  select * into _p from private.resolve_price(_purpose, _plan_id, _course_id, _discount_code, _uid);

  insert into public.payments (user_id, purpose, plan_id, course_id, amount_dzd, discount_code_id,
                               discount_dzd, total_dzd, method, provider)
  values (_uid, _purpose, _plan_id, _course_id, _p.amount_dzd, _p.discount_code_id,
          _p.discount_dzd, _p.amount_dzd - _p.discount_dzd, _method,
          case when _method = 'bank_transfer' then 'manual'::public.payment_provider else 'chargily'::public.payment_provider end)
  returning id into _id;
  return _id;
end;
$$;

create or replace function public.attach_payment_receipt(_payment_id uuid, _receipt_path text, _payer_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if _receipt_path is null or _receipt_path !~ ('^' || (select auth.uid())::text || '/') then
    raise exception 'Receipt must be uploaded to your own folder' using errcode = '42501';
  end if;
  update public.payments
     set receipt_path = _receipt_path, payer_note = left(_payer_note, 1000), status = 'awaiting_verification'
   where id = _payment_id and user_id = (select auth.uid())
     and provider = 'manual' and status in ('pending', 'awaiting_verification');
  if not found then
    raise exception 'Payment not found or not editable' using errcode = 'P0002';
  end if;
end;
$$;

create or replace function public.cancel_payment(_payment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.payments set status = 'cancelled'
   where id = _payment_id and user_id = (select auth.uid()) and status in ('pending', 'awaiting_verification');
  if not found then
    raise exception 'Payment not found or not cancellable' using errcode = 'P0002';
  end if;
end;
$$;

-- Grants what was paid for, issues the invoice and notifies the user.
create or replace function private.fulfil_payment(_payment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _pay public.payments%rowtype;
  _plan public.subscription_plans%rowtype;
  _start timestamptz;
  _profile public.profiles%rowtype;
  _description text;
begin
  select * into _pay from public.payments where id = _payment_id;
  select * into _profile from public.profiles where id = _pay.user_id;

  if _pay.purpose = 'subscription' then
    select * into _plan from public.subscription_plans where id = _pay.plan_id;
    -- Renewal: a new period starts when the user's latest period for this plan ends.
    select greatest(now(), coalesce(max(ends_at), now())) into _start
    from public.subscriptions
    where user_id = _pay.user_id and plan_id = _pay.plan_id and status = 'active' and ends_at > now();
    insert into public.subscriptions (user_id, plan_id, status, starts_at, ends_at, payment_id)
    values (_pay.user_id, _pay.plan_id, 'active', _start, _start + make_interval(days => _plan.duration_days), _pay.id);
    _description := _plan.name_ar;
  else
    insert into public.enrollments (course_id, student_id, source, status)
    values (_pay.course_id, _pay.user_id, 'purchase', 'active')
    on conflict (course_id, student_id) do update set source = 'purchase', status = 'active', expires_at = null;
    select title into _description from public.courses where id = _pay.course_id;
  end if;

  if _pay.discount_code_id is not null then
    insert into public.discount_redemptions (discount_code_id, user_id, payment_id)
    values (_pay.discount_code_id, _pay.user_id, _pay.id)
    on conflict (payment_id) do nothing;
  end if;

  insert into public.invoices (payment_id, invoice_number, billed_name, billed_email, description,
                               subtotal_dzd, discount_dzd, total_dzd)
  values (
    _pay.id,
    'ADZ-' || to_char(now() at time zone 'Africa/Algiers', 'YYYY') || '-' || lpad(nextval('private.invoice_number_seq')::text, 6, '0'),
    coalesce(nullif(_profile.full_name, ''), _profile.email, '—'),
    _profile.email,
    coalesce(_description, '—'),
    _pay.amount_dzd, _pay.discount_dzd, _pay.total_dzd
  )
  on conflict (payment_id) do nothing;

  insert into public.notifications (user_id, kind, title, body, link)
  values (_pay.user_id, 'payment', 'تم تأكيد الدفع', coalesce(_description, ''), '/dashboard/billing');
end;
$$;

-- Manual verification by an administrator (bank transfer / CCP / BaridiMob).
create or replace function public.verify_payment(_payment_id uuid, _approve boolean, _note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _status public.payment_status;
  _user uuid;
begin
  if not public.has_permission('payments.verify') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select status, user_id into _status, _user from public.payments
   where id = _payment_id and provider = 'manual' for update;
  if not found then
    raise exception 'Payment not found' using errcode = 'P0002';
  end if;
  if _status not in ('pending', 'awaiting_verification') then
    raise exception 'Payment already processed' using errcode = '22023';
  end if;

  update public.payments
     set status = case when _approve then 'paid'::public.payment_status else 'failed'::public.payment_status end,
         paid_at = case when _approve then now() end,
         reviewed_by = (select auth.uid()), reviewed_at = now(), review_note = left(_note, 1000)
   where id = _payment_id;

  if _approve then
    perform private.fulfil_payment(_payment_id);
  else
    insert into public.notifications (user_id, kind, title, body, link)
    values (_user, 'payment', 'تعذر التحقق من الدفع', coalesce(left(_note, 500), ''), '/dashboard/billing');
  end if;
end;
$$;

-- Server-only: attach the provider's checkout reference after creating it.
create or replace function public.set_payment_provider_reference(_payment_id uuid, _reference text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.payments set provider_reference = _reference
  where id = _payment_id and provider <> 'manual' and status = 'pending';
$$;

-- Server-only: called after a provider webhook signature has been verified.
-- Idempotent; rejects amount mismatches.
create or replace function public.confirm_provider_payment(
  _provider public.payment_provider, _reference text, _amount_dzd integer, _success boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  _pay public.payments%rowtype;
begin
  select * into _pay from public.payments
   where provider = _provider and provider_reference = _reference for update;
  if not found then
    raise exception 'Unknown payment reference' using errcode = 'P0002';
  end if;
  if _pay.status = 'paid' then
    return _pay.id; -- already processed
  end if;
  if _pay.status <> 'pending' then
    raise exception 'Payment is not pending' using errcode = '22023';
  end if;
  if _success then
    if _amount_dzd <> _pay.total_dzd then
      raise exception 'Amount mismatch' using errcode = '22023';
    end if;
    update public.payments set status = 'paid', paid_at = now() where id = _pay.id;
    perform private.fulfil_payment(_pay.id);
  else
    update public.payments set status = 'failed' where id = _pay.id;
  end if;
  return _pay.id;
end;
$$;

revoke execute on function public.preview_price(public.payment_purpose, uuid, uuid, text) from public, anon;
revoke execute on function public.create_payment_request(public.payment_purpose, public.payment_method, uuid, uuid, text) from public, anon;
revoke execute on function public.attach_payment_receipt(uuid, text, text) from public, anon;
revoke execute on function public.cancel_payment(uuid) from public, anon;
revoke execute on function public.verify_payment(uuid, boolean, text) from public, anon;
revoke execute on function public.set_payment_provider_reference(uuid, text) from public, anon, authenticated;
revoke execute on function public.confirm_provider_payment(public.payment_provider, text, integer, boolean) from public, anon, authenticated;
grant execute on function public.preview_price(public.payment_purpose, uuid, uuid, text) to authenticated, service_role;
grant execute on function public.create_payment_request(public.payment_purpose, public.payment_method, uuid, uuid, text) to authenticated, service_role;
grant execute on function public.attach_payment_receipt(uuid, text, text) to authenticated, service_role;
grant execute on function public.cancel_payment(uuid) to authenticated, service_role;
grant execute on function public.verify_payment(uuid, boolean, text) to authenticated, service_role;
grant execute on function public.set_payment_provider_reference(uuid, text) to service_role;
grant execute on function public.confirm_provider_payment(public.payment_provider, text, integer, boolean) to service_role;

-- -----------------------------------------------------------------------------
-- Row Level Security & privileges
-- -----------------------------------------------------------------------------
alter table public.discount_codes enable row level security;
alter table public.payments enable row level security;
alter table public.discount_redemptions enable row level security;
alter table public.invoices enable row level security;
alter table public.payment_events enable row level security;

revoke all on public.discount_codes, public.payments, public.discount_redemptions,
  public.invoices, public.payment_events from anon, authenticated;

grant select, insert, update, delete on public.discount_codes to authenticated;
create policy discount_codes_manage on public.discount_codes for all to authenticated
  using (public.has_permission('billing.manage')) with check (public.has_permission('billing.manage'));

grant select on public.payments, public.discount_redemptions, public.invoices, public.payment_events to authenticated;
create policy payments_select on public.payments for select to authenticated
  using (user_id = (select auth.uid()) or public.has_permission('payments.view'));
create policy discount_redemptions_select on public.discount_redemptions for select to authenticated
  using (user_id = (select auth.uid()) or public.has_permission('billing.manage'));
create policy invoices_select on public.invoices for select to authenticated
  using (exists (select 1 from public.payments p where p.id = payment_id and p.user_id = (select auth.uid()))
         or public.has_permission('payments.view'));
create policy payment_events_select on public.payment_events for select to authenticated
  using (public.has_permission('payments.view'));
