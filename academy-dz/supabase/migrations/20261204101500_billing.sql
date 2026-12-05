-- =============================================================================
-- ACADEMY DZ — Migration 16: Billing operations (phase 7)
--
--  * A receipt can only be attached once the file really is in storage.
--  * A provider's confirmation of money received always wins: a checkout that
--    the student cancelled (or that was marked failed) but that the provider
--    reports as paid is fulfilled, never lost.
--  * Administrators can grant or revoke a subscription by hand (cash, gifts,
--    corrections), with an audit trail.
--  * Billing figures for the administration dashboard.
-- =============================================================================

create or replace function public.attach_payment_receipt(_payment_id uuid, _receipt_path text, _payer_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if _receipt_path is null or _receipt_path !~ ('^' || (select auth.uid())::text || '/') or _receipt_path like '%..%' then
    raise exception 'Receipt must be uploaded to your own folder' using errcode = '42501';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'payment-receipts' and o.name = _receipt_path) then
    raise exception 'Receipt file not found' using errcode = 'P0002';
  end if;
  update public.payments
     set receipt_path = _receipt_path, payer_note = left(nullif(trim(_payer_note), ''), 1000), status = 'awaiting_verification'
   where id = _payment_id and user_id = (select auth.uid())
     and provider = 'manual' and status in ('pending', 'awaiting_verification');
  if not found then
    raise exception 'Payment not found or not editable' using errcode = 'P0002';
  end if;
end;
$$;

-- Only manual payments may be cancelled by the payer; an online checkout is
-- settled by the provider (it simply stays pending if abandoned).
create or replace function public.cancel_payment(_payment_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.payments set status = 'cancelled'
   where id = _payment_id and user_id = (select auth.uid())
     and (status in ('pending', 'awaiting_verification') and (provider = 'manual' or provider_reference is null));
  if not found then
    raise exception 'Payment not found or not cancellable' using errcode = 'P0002';
  end if;
end;
$$;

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
  if _pay.status in ('paid', 'refunded') then
    return _pay.id; -- already processed
  end if;
  if _success then
    if _amount_dzd <> _pay.total_dzd then
      raise exception 'Amount mismatch' using errcode = '22023';
    end if;
    update public.payments set status = 'paid', paid_at = now() where id = _pay.id;
    perform private.fulfil_payment(_pay.id);
  elsif _pay.status = 'pending' then
    update public.payments set status = 'failed' where id = _pay.id;
  end if;
  return _pay.id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Manual grants
-- -----------------------------------------------------------------------------
create or replace function public.grant_subscription(_user_id uuid, _plan_id uuid, _days integer default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  _plan public.subscription_plans%rowtype;
  _start timestamptz;
  _id uuid;
begin
  if not public.has_permission('billing.manage') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if _days is not null and (_days < 1 or _days > 400) then
    raise exception 'Duration must be between 1 and 400 days' using errcode = '22023';
  end if;
  select * into _plan from public.subscription_plans where id = _plan_id;
  if not found then
    raise exception 'Plan not found' using errcode = 'P0002';
  end if;
  if not exists (select 1 from public.profiles where id = _user_id and status = 'active') then
    raise exception 'User not found or suspended' using errcode = 'P0002';
  end if;
  select greatest(now(), coalesce(max(ends_at), now())) into _start
  from public.subscriptions
  where user_id = _user_id and plan_id = _plan_id and status = 'active' and ends_at > now();
  insert into public.subscriptions (user_id, plan_id, status, starts_at, ends_at, granted_by)
  values (_user_id, _plan_id, 'active', _start, _start + make_interval(days => coalesce(_days, _plan.duration_days)), (select auth.uid()))
  returning id into _id;
  insert into public.notifications (user_id, kind, title, body, link)
  values (_user_id, 'payment', 'تم تفعيل اشتراكك', _plan.name_ar, '/dashboard/billing');
  return _id;
end;
$$;

create or replace function public.revoke_subscription(_subscription_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_permission('billing.manage') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update public.subscriptions set status = 'cancelled', cancelled_at = now()
   where id = _subscription_id and status in ('active', 'pending');
  if not found then
    raise exception 'Subscription not found or not active' using errcode = 'P0002';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Figures for the administration (Algeria calendar month)
-- -----------------------------------------------------------------------------
create or replace function public.billing_stats()
returns table (awaiting integer, pending_online integer, paid_month_count integer, paid_month_dzd bigint, active_subscribers integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _month_start timestamptz := (date_trunc('month', now() at time zone 'Africa/Algiers')) at time zone 'Africa/Algiers';
begin
  if not public.has_permission('payments.view') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return query
  select
    (select count(*)::integer from public.payments p where p.status = 'awaiting_verification'),
    (select count(*)::integer from public.payments p where p.status = 'pending' and p.provider <> 'manual'),
    (select count(*)::integer from public.payments p where p.status = 'paid' and p.paid_at >= _month_start),
    (select coalesce(sum(p.total_dzd), 0)::bigint from public.payments p where p.status = 'paid' and p.paid_at >= _month_start),
    (select count(distinct s.user_id)::integer from public.subscriptions s
      where s.status = 'active' and s.starts_at <= now() and s.ends_at > now());
end;
$$;

revoke execute on function public.grant_subscription(uuid, uuid, integer) from public, anon;
revoke execute on function public.revoke_subscription(uuid) from public, anon;
revoke execute on function public.billing_stats() from public, anon;
grant execute on function public.grant_subscription(uuid, uuid, integer) to authenticated, service_role;
grant execute on function public.revoke_subscription(uuid) to authenticated, service_role;
grant execute on function public.billing_stats() to authenticated, service_role;
