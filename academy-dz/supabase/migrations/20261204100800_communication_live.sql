-- =============================================================================
-- ACADEMY DZ — Migration 09: Notifications, announcements, messaging,
-- course discussions, moderation and live classes.
-- =============================================================================

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind ~ '^[a-z_]{2,40}$'),
  title text not null check (char_length(title) between 1 and 200),
  body text check (char_length(body) <= 2000),
  link text check (link ~ '^/' and char_length(link) <= 500),
  data jsonb not null default '{}'::jsonb,
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  scope public.announcement_scope not null,
  course_id uuid references public.courses (id) on delete cascade,
  level_id uuid references public.levels (id) on delete cascade,
  title text not null check (char_length(title) between 2 and 200),
  body text not null check (char_length(body) between 1 and 10000),
  is_pinned boolean not null default false,
  published_at timestamptz not null default now(),
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (scope = 'platform' and course_id is null and level_id is null)
    or (scope = 'course' and course_id is not null and level_id is null)
    or (scope = 'level' and level_id is not null and course_id is null)
  ),
  check (expires_at is null or expires_at > published_at)
);
create index announcements_feed_idx on public.announcements (scope, published_at desc);
create index announcements_course_idx on public.announcements (course_id) where course_id is not null;
create trigger announcements_set_updated_at before update on public.announcements for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Messaging
-- -----------------------------------------------------------------------------
create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  created_by uuid references public.profiles (id) on delete set null,
  subject text check (char_length(subject) <= 200),
  course_id uuid references public.courses (id) on delete set null,
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now()
);
create index conversations_last_message_idx on public.conversations (last_message_at desc);

create table public.conversation_participants (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  last_read_at timestamptz,
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
create index conversation_participants_user_idx on public.conversation_participants (user_id);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 5000),
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz
);
create index messages_conversation_idx on public.messages (conversation_id, created_at desc);

create or replace function public.is_conversation_participant(_conversation_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.conversation_participants cp
    join public.profiles p on p.id = cp.user_id and p.status = 'active'
    where cp.conversation_id = _conversation_id and cp.user_id = (select auth.uid())
  );
$$;

-- Who may start a conversation with whom:
--  * staff (users.view / content.moderate) ↔ anyone
--  * a student ↔ a teacher of a course the student is enrolled in
create or replace function private.can_message(_from uuid, _to uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select _from <> _to
    and exists (select 1 from public.profiles where id = _to and status = 'active')
    and (
      public.has_permission('users.view')
      or public.has_permission('content.moderate')
      or exists (select 1 from public.user_roles ur where ur.user_id = _to and ur.role in ('super_admin', 'content_manager'))
      or exists (
        select 1 from public.enrollments e join public.courses c on c.id = e.course_id
        where e.status = 'active'
          and ((e.student_id = _from and c.teacher_id = _to) or (e.student_id = _to and c.teacher_id = _from))
      )
    );
$$;

create or replace function public.start_conversation(_recipient_id uuid, _subject text, _body text, _course_id uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := (select auth.uid());
  _conversation uuid;
begin
  if _uid is null or not exists (select 1 from public.profiles where id = _uid and status = 'active') then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if not private.can_message(_uid, _recipient_id) then
    raise exception 'You cannot message this user' using errcode = '42501';
  end if;
  if not public.check_rate_limit('conversation.start', 10, 3600) then
    raise exception 'Too many new conversations, try again later' using errcode = '54000';
  end if;
  if char_length(coalesce(trim(_body), '')) = 0 then
    raise exception 'Message is empty' using errcode = '22023';
  end if;

  insert into public.conversations (created_by, subject, course_id)
  values (_uid, left(_subject, 200), _course_id)
  returning id into _conversation;
  insert into public.conversation_participants (conversation_id, user_id, last_read_at)
  values (_conversation, _uid, now()), (_conversation, _recipient_id, null);
  insert into public.messages (conversation_id, sender_id, body) values (_conversation, _uid, left(_body, 5000));
  insert into public.notifications (user_id, kind, title, body, link)
  values (_recipient_id, 'message', coalesce(nullif(left(_subject, 200), ''), 'رسالة جديدة'), left(_body, 200),
          '/dashboard/messages/' || _conversation::text);
  return _conversation;
end;
$$;

create or replace function private.on_message_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and not public.check_rate_limit('message.send', 30, 60) then
    raise exception 'You are sending messages too quickly' using errcode = '54000';
  end if;
  update public.conversations set last_message_at = new.created_at where id = new.conversation_id;
  update public.conversation_participants set last_read_at = new.created_at
   where conversation_id = new.conversation_id and user_id = new.sender_id;
  return new;
end;
$$;
create trigger messages_before_insert before insert on public.messages
  for each row execute function private.on_message_insert();

revoke execute on function public.is_conversation_participant(uuid) from public;
revoke execute on function public.start_conversation(uuid, text, text, uuid) from public, anon;
grant execute on function public.is_conversation_participant(uuid) to authenticated, service_role;
grant execute on function public.start_conversation(uuid, text, text, uuid) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Course discussions & moderation
-- -----------------------------------------------------------------------------
create table public.comments (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses (id) on delete cascade,
  lesson_id uuid,
  parent_id uuid references public.comments (id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 5000),
  status public.comment_status not null default 'visible',
  moderated_by uuid references public.profiles (id) on delete set null,
  edited_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (lesson_id, course_id) references public.lessons (id, course_id) on delete cascade
);
create index comments_thread_idx on public.comments (course_id, lesson_id, created_at);
create index comments_parent_idx on public.comments (parent_id);
create index comments_status_idx on public.comments (status) where status <> 'visible';
create trigger comments_set_updated_at before update on public.comments for each row execute function public.set_updated_at();

create table public.content_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  comment_id uuid references public.comments (id) on delete cascade,
  message_id uuid references public.messages (id) on delete cascade,
  reason text not null check (char_length(reason) between 3 and 1000),
  status public.report_status not null default 'open',
  resolved_by uuid references public.profiles (id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  check (num_nonnulls(comment_id, message_id) = 1)
);
create unique index content_reports_once_comment on public.content_reports (reporter_id, comment_id) where comment_id is not null;
create unique index content_reports_once_message on public.content_reports (reporter_id, message_id) where message_id is not null;
create index content_reports_status_idx on public.content_reports (status, created_at);

create or replace function private.guard_comment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _is_moderator boolean := public.has_permission('content.moderate')
                           or public.can_manage_course(coalesce(new.course_id, old.course_id));
begin
  if tg_op = 'INSERT' then
    if (select auth.uid()) is not null and not public.check_rate_limit('comment.create', 10, 60) then
      raise exception 'You are commenting too quickly' using errcode = '54000';
    end if;
    if new.parent_id is not null and not exists (
      select 1 from public.comments p
      where p.id = new.parent_id and p.course_id = new.course_id
        and p.lesson_id is not distinct from new.lesson_id and p.parent_id is null
    ) then
      raise exception 'Invalid reply target' using errcode = '22023';
    end if;
    new.status := 'visible';
    return new;
  end if;

  if new.body is distinct from old.body then
    if old.author_id <> (select auth.uid()) then
      raise exception 'Only the author can edit a comment' using errcode = '42501';
    end if;
    new.edited_at := now();
  end if;
  if new.status is distinct from old.status then
    -- Automatic moderation (e.g. hide after reports) runs as a trusted system action.
    if current_setting('academy.system_action', true) = 'on' then
      return new;
    end if;
    if not _is_moderator and not (old.author_id = (select auth.uid()) and new.status = 'deleted') then
      raise exception 'Only moderators can change comment status' using errcode = '42501';
    end if;
    if _is_moderator then
      new.moderated_by := (select auth.uid());
    end if;
  end if;
  return new;
end;
$$;
create trigger comments_guard before insert or update on public.comments
  for each row execute function private.guard_comment();

-- Three open reports hide a comment until a moderator reviews it.
create or replace function private.on_report_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.comment_id is not null and (
    select count(*) from public.content_reports where comment_id = new.comment_id and status = 'open'
  ) >= 3 then
    perform set_config('academy.system_action', 'on', true);
    update public.comments set status = 'hidden' where id = new.comment_id and status = 'visible';
    perform set_config('academy.system_action', 'off', true);
  end if;
  return null;
end;
$$;
create trigger content_reports_auto_hide after insert on public.content_reports
  for each row execute function private.on_report_insert();

create or replace function public.resolve_report(_report_id uuid, _action text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _r public.content_reports%rowtype;
begin
  if not public.has_permission('content.moderate') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if _action not in ('dismiss', 'hide', 'restore', 'delete') then
    raise exception 'Invalid action' using errcode = '22023';
  end if;
  select * into _r from public.content_reports where id = _report_id for update;
  if not found then
    raise exception 'Report not found' using errcode = 'P0002';
  end if;
  if _r.comment_id is not null and _action in ('hide', 'restore', 'delete') then
    update public.comments
       set status = case _action when 'hide' then 'hidden'::public.comment_status
                                 when 'restore' then 'visible'::public.comment_status
                                 else 'deleted'::public.comment_status end,
           moderated_by = (select auth.uid())
     where id = _r.comment_id;
  elsif _r.message_id is not null and _action = 'delete' then
    update public.messages set deleted_at = now() where id = _r.message_id;
  end if;
  update public.content_reports
     set status = case when _action = 'dismiss' then 'dismissed'::public.report_status else 'resolved'::public.report_status end,
         resolved_by = (select auth.uid()), resolved_at = now()
   where (comment_id is not distinct from _r.comment_id and message_id is not distinct from _r.message_id) and status = 'open';
  perform private.write_audit('moderate:' || _action, 'content_reports', _report_id::text, null);
end;
$$;
revoke execute on function public.resolve_report(uuid, text) from public, anon;
grant execute on function public.resolve_report(uuid, text) to authenticated, service_role;

-- Helpers used by policies (SECURITY DEFINER avoids cross-table policy recursion).
create or replace function private.can_report_comment(_comment_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.comments c where c.id = _comment_id and public.can_access_course(c.course_id));
$$;

create or replace function private.can_report_message(_message_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.messages m where m.id = _message_id and public.is_conversation_participant(m.conversation_id));
$$;

create or replace function private.is_message_reported(_message_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.content_reports r where r.message_id = _message_id);
$$;
grant execute on function private.can_report_comment(uuid) to authenticated, service_role;
grant execute on function private.can_report_message(uuid) to authenticated, service_role;
grant execute on function private.is_message_reported(uuid) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Live classes
-- -----------------------------------------------------------------------------
create table public.live_sessions (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  course_id uuid references public.courses (id) on delete cascade,
  title text not null check (char_length(title) between 3 and 200),
  description text check (char_length(description) <= 5000),
  starts_at timestamptz not null,
  duration_minutes smallint not null default 60 check (duration_minutes between 5 and 600),
  provider public.live_provider not null,
  capacity integer check (capacity > 0),
  status public.live_status not null default 'scheduled',
  replay_url text check (replay_url ~ '^https://' and char_length(replay_url) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index live_sessions_upcoming_idx on public.live_sessions (status, starts_at);
create index live_sessions_teacher_idx on public.live_sessions (teacher_id, starts_at desc);
create trigger live_sessions_set_updated_at before update on public.live_sessions for each row execute function public.set_updated_at();

-- Meeting links are revealed only through join_live_session().
create table public.live_session_links (
  session_id uuid primary key references public.live_sessions (id) on delete cascade,
  meeting_url text not null check (meeting_url ~ '^https://' and char_length(meeting_url) <= 1000),
  passcode text check (char_length(passcode) <= 100),
  updated_at timestamptz not null default now()
);

create table public.live_attendance (
  session_id uuid not null references public.live_sessions (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  registered_at timestamptz not null default now(),
  attended_at timestamptz,
  primary key (session_id, student_id)
);
create index live_attendance_student_idx on public.live_attendance (student_id);

create or replace function public.can_manage_live(_session_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.live_sessions s
    where s.id = _session_id
      and ((s.teacher_id = (select auth.uid()) and public.has_permission('live.create'))
           or public.has_permission('courses.manage_all'))
  );
$$;

create or replace function public.register_for_live(_session_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _s public.live_sessions%rowtype;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  select * into _s from public.live_sessions where id = _session_id for update;
  if not found or _s.status not in ('scheduled', 'live') then
    raise exception 'Live session not available' using errcode = 'P0002';
  end if;
  if _s.course_id is not null and not public.can_access_course(_s.course_id) then
    raise exception 'This live class is reserved for course members' using errcode = '42501';
  end if;
  if _s.capacity is not null and (select count(*) from public.live_attendance where session_id = _session_id) >= _s.capacity then
    raise exception 'This live class is full' using errcode = '22023';
  end if;
  insert into public.live_attendance (session_id, student_id) values (_session_id, (select auth.uid()))
  on conflict do nothing;
end;
$$;

-- Returns the meeting link to registered students from 15 minutes before the
-- start until the end, and records attendance.
create or replace function public.join_live_session(_session_id uuid)
returns table (meeting_url text, passcode text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  _s public.live_sessions%rowtype;
begin
  select * into _s from public.live_sessions where id = _session_id;
  if not found then
    raise exception 'Live session not found' using errcode = 'P0002';
  end if;
  if not public.can_manage_live(_session_id) then
    if not exists (select 1 from public.live_attendance where session_id = _session_id and student_id = (select auth.uid())) then
      raise exception 'Register for this live class first' using errcode = '42501';
    end if;
    if _s.status = 'cancelled' or now() < _s.starts_at - interval '15 minutes'
       or now() > _s.starts_at + make_interval(mins => _s.duration_minutes) then
      raise exception 'This live class is not open right now' using errcode = '22023';
    end if;
    update public.live_attendance set attended_at = coalesce(attended_at, now())
     where session_id = _session_id and student_id = (select auth.uid());
  end if;
  return query select l.meeting_url, l.passcode from public.live_session_links l where l.session_id = _session_id;
end;
$$;

revoke execute on function public.can_manage_live(uuid) from public;
revoke execute on function public.register_for_live(uuid) from public, anon;
revoke execute on function public.join_live_session(uuid) from public, anon;
grant execute on function public.can_manage_live(uuid) to authenticated, service_role;
grant execute on function public.register_for_live(uuid) to authenticated, service_role;
grant execute on function public.join_live_session(uuid) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Row Level Security & privileges
-- -----------------------------------------------------------------------------
alter table public.notifications enable row level security;
alter table public.announcements enable row level security;
alter table public.conversations enable row level security;
alter table public.conversation_participants enable row level security;
alter table public.messages enable row level security;
alter table public.comments enable row level security;
alter table public.content_reports enable row level security;
alter table public.live_sessions enable row level security;
alter table public.live_session_links enable row level security;
alter table public.live_attendance enable row level security;

revoke all on public.notifications, public.announcements, public.conversations,
  public.conversation_participants, public.messages, public.comments, public.content_reports,
  public.live_sessions, public.live_session_links, public.live_attendance from anon, authenticated;

-- notifications: own only; users may only mark as read or delete
grant select, delete on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;
create policy notifications_select on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy notifications_update on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notifications_delete on public.notifications for delete to authenticated
  using (user_id = (select auth.uid()));

-- announcements
grant select on public.announcements to anon, authenticated;
grant insert (scope, course_id, level_id, title, body, is_pinned, published_at, expires_at) on public.announcements to authenticated;
grant update (title, body, is_pinned, published_at, expires_at) on public.announcements to authenticated;
grant delete on public.announcements to authenticated;
create policy announcements_select on public.announcements for select to anon, authenticated
  using (
    (published_at <= now() and (expires_at is null or expires_at > now())
      and (scope in ('platform', 'level') or (scope = 'course' and public.can_access_course(course_id))))
    or author_id = (select auth.uid())
    or public.has_permission('announcements.platform')
  );
create policy announcements_insert on public.announcements for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and case scope
      when 'course' then public.can_manage_course(course_id)
      else public.has_permission('announcements.platform')
    end
  );
create policy announcements_modify on public.announcements for update to authenticated
  using (author_id = (select auth.uid()) or public.has_permission('announcements.platform'))
  with check (author_id = (select auth.uid()) or public.has_permission('announcements.platform'));
create policy announcements_delete on public.announcements for delete to authenticated
  using (author_id = (select auth.uid()) or public.has_permission('announcements.platform'));

-- conversations & messages: participants only (moderators see reported messages via reports)
grant select on public.conversations, public.conversation_participants to authenticated;
grant update (last_read_at) on public.conversation_participants to authenticated;
create policy conversations_select on public.conversations for select to authenticated
  using (public.is_conversation_participant(id));
create policy conversation_participants_select on public.conversation_participants for select to authenticated
  using (public.is_conversation_participant(conversation_id));
create policy conversation_participants_update on public.conversation_participants for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select on public.messages to authenticated;
grant insert (conversation_id, body) on public.messages to authenticated;
create policy messages_select on public.messages for select to authenticated
  using (
    public.is_conversation_participant(conversation_id)
    or (public.has_permission('content.moderate') and private.is_message_reported(id))
  );
create policy messages_insert on public.messages for insert to authenticated
  with check (sender_id = (select auth.uid()) and public.is_conversation_participant(conversation_id));

-- comments
grant select on public.comments to authenticated;
grant insert (course_id, lesson_id, parent_id, body) on public.comments to authenticated;
grant update (body, status) on public.comments to authenticated;
create policy comments_select on public.comments for select to authenticated
  using (
    (status = 'visible' and public.can_access_course(course_id))
    or author_id = (select auth.uid())
    or public.has_permission('content.moderate')
    or public.can_manage_course(course_id)
  );
create policy comments_insert on public.comments for insert to authenticated
  with check (author_id = (select auth.uid()) and public.can_access_course(course_id));
create policy comments_update on public.comments for update to authenticated
  using (author_id = (select auth.uid()) or public.has_permission('content.moderate') or public.can_manage_course(course_id))
  with check (author_id = (select auth.uid()) or public.has_permission('content.moderate') or public.can_manage_course(course_id));

-- reports
grant select on public.content_reports to authenticated;
grant insert (comment_id, message_id, reason) on public.content_reports to authenticated;
create policy content_reports_select on public.content_reports for select to authenticated
  using (reporter_id = (select auth.uid()) or public.has_permission('content.moderate'));
create policy content_reports_insert on public.content_reports for insert to authenticated
  with check (
    reporter_id = (select auth.uid())
    and (
      (comment_id is not null and private.can_report_comment(comment_id))
      or (message_id is not null and private.can_report_message(message_id))
    )
  );

-- live sessions
grant select on public.live_sessions to anon, authenticated;
grant insert (teacher_id, course_id, title, description, starts_at, duration_minutes, provider, capacity, status, replay_url)
  on public.live_sessions to authenticated;
grant update (course_id, title, description, starts_at, duration_minutes, provider, capacity, status, replay_url)
  on public.live_sessions to authenticated;
grant delete on public.live_sessions to authenticated;
create policy live_sessions_select on public.live_sessions for select to anon, authenticated
  using (
    status <> 'cancelled' and (course_id is null or exists (select 1 from public.courses c where c.id = course_id and c.status = 'published'))
    or teacher_id = (select auth.uid())
    or public.has_permission('courses.manage_all')
  );
create policy live_sessions_insert on public.live_sessions for insert to authenticated
  with check (
    (teacher_id = (select auth.uid()) and public.has_permission('live.create')
      and (course_id is null or public.can_manage_course(course_id)))
    or public.has_permission('courses.manage_all')
  );
create policy live_sessions_update on public.live_sessions for update to authenticated
  using (public.can_manage_live(id))
  with check (public.can_manage_live(id) and (course_id is null or public.can_manage_course(course_id)));
create policy live_sessions_delete on public.live_sessions for delete to authenticated
  using (public.can_manage_live(id));

grant select, insert, update, delete on public.live_session_links to authenticated;
create policy live_session_links_manage on public.live_session_links for all to authenticated
  using (public.can_manage_live(session_id)) with check (public.can_manage_live(session_id));

grant select, delete on public.live_attendance to authenticated;
create policy live_attendance_select on public.live_attendance for select to authenticated
  using (student_id = (select auth.uid()) or public.can_manage_live(session_id));
create policy live_attendance_cancel_own on public.live_attendance for delete to authenticated
  using (student_id = (select auth.uid()) and attended_at is null);
