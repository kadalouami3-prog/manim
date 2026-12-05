-- =============================================================================
-- ACADEMY DZ — Migration 03: Curriculum structure, students, teachers
-- The structure (levels, streams, subjects) is reference data and is editable
-- from the admin dashboard. No educational content is created here.
-- =============================================================================

create table public.levels (
  id uuid primary key default gen_random_uuid(),
  cycle public.education_cycle not null,
  code text not null unique check (code ~ '^[A-Z0-9_-]{1,16}$'),
  name_ar text not null check (char_length(name_ar) between 2 and 120),
  name_fr text check (char_length(name_fr) <= 120),
  name_en text check (char_length(name_en) <= 120),
  exam_track public.exam_track not null default 'none',
  sort_order smallint not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.streams (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9_-]{1,16}$'),
  name_ar text not null check (char_length(name_ar) between 2 and 120),
  name_fr text check (char_length(name_fr) <= 120),
  name_en text check (char_length(name_en) <= 120),
  sort_order smallint not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.level_streams (
  level_id uuid not null references public.levels (id) on delete cascade,
  stream_id uuid not null references public.streams (id) on delete cascade,
  primary key (level_id, stream_id)
);
create index level_streams_stream_idx on public.level_streams (stream_id);

create table public.subjects (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z_]{2,32}$'),
  name_ar text not null check (char_length(name_ar) between 2 and 120),
  name_fr text check (char_length(name_fr) <= 120),
  name_en text check (char_length(name_en) <= 120),
  color text not null default '#1e3a8a' check (color ~ '^#[0-9a-fA-F]{6}$'),
  icon text not null default 'book-open' check (icon ~ '^[a-z0-9-]{1,40}$'),
  sort_order smallint not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Which subjects are taught at which level (optionally per stream).
create table public.level_subjects (
  id uuid primary key default gen_random_uuid(),
  level_id uuid not null references public.levels (id) on delete cascade,
  stream_id uuid references public.streams (id) on delete cascade,
  subject_id uuid not null references public.subjects (id) on delete cascade,
  unique nulls not distinct (level_id, stream_id, subject_id)
);
create index level_subjects_subject_idx on public.level_subjects (subject_id);

create table public.chapters (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects (id) on delete restrict,
  level_id uuid not null references public.levels (id) on delete restrict,
  title_ar text not null check (char_length(title_ar) between 2 and 200),
  title_fr text check (char_length(title_fr) <= 200),
  title_en text check (char_length(title_en) <= 200),
  description text check (char_length(description) <= 5000),
  sort_order smallint not null default 0,
  is_published boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  search_vector tsvector generated always as (
    public.build_search_vector(title_ar, coalesce(title_fr, '') || ' ' || coalesce(title_en, ''), description)
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index chapters_level_subject_idx on public.chapters (level_id, subject_id, sort_order);
create index chapters_search_idx on public.chapters using gin (search_vector);

-- Empty = the chapter applies to every stream of its level.
create table public.chapter_streams (
  chapter_id uuid not null references public.chapters (id) on delete cascade,
  stream_id uuid not null references public.streams (id) on delete cascade,
  primary key (chapter_id, stream_id)
);
create index chapter_streams_stream_idx on public.chapter_streams (stream_id);

create trigger levels_set_updated_at before update on public.levels for each row execute function public.set_updated_at();
create trigger streams_set_updated_at before update on public.streams for each row execute function public.set_updated_at();
create trigger subjects_set_updated_at before update on public.subjects for each row execute function public.set_updated_at();
create trigger chapters_set_updated_at before update on public.chapters for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Reference data: the Algerian school structure
-- -----------------------------------------------------------------------------
insert into public.levels (cycle, code, name_ar, name_fr, name_en, exam_track, sort_order) values
  ('middle',    '1AM', 'السنة الأولى متوسط',  '1ère année moyenne',  '1st year middle school', 'none', 1),
  ('middle',    '2AM', 'السنة الثانية متوسط', '2ème année moyenne',  '2nd year middle school', 'none', 2),
  ('middle',    '3AM', 'السنة الثالثة متوسط', '3ème année moyenne',  '3rd year middle school', 'none', 3),
  ('middle',    '4AM', 'السنة الرابعة متوسط', '4ème année moyenne',  '4th year middle school', 'bem',  4),
  ('secondary', '1AS', 'السنة الأولى ثانوي',  '1ère année secondaire', '1st year secondary',   'none', 5),
  ('secondary', '2AS', 'السنة الثانية ثانوي', '2ème année secondaire', '2nd year secondary',   'none', 6),
  ('secondary', '3AS', 'السنة الثالثة ثانوي', '3ème année secondaire', '3rd year secondary',   'bac',  7);

insert into public.streams (code, name_ar, name_fr, name_en, sort_order) values
  ('TCST', 'جذع مشترك علوم وتكنولوجيا', 'Tronc commun sciences et technologie', 'Common core: science & technology', 1),
  ('TCL',  'جذع مشترك آداب',            'Tronc commun lettres',                  'Common core: literature',          2),
  ('SE',   'علوم تجريبية',              'Sciences expérimentales',               'Experimental sciences',            3),
  ('M',    'رياضيات',                   'Mathématiques',                         'Mathematics',                      4),
  ('TM',   'تقني رياضي',                'Technique mathématique',                'Technical mathematics',            5),
  ('GE',   'تسيير واقتصاد',             'Gestion et économie',                   'Management & economics',           6),
  ('LE',   'لغات أجنبية',               'Langues étrangères',                    'Foreign languages',                7),
  ('LP',   'آداب وفلسفة',               'Lettres et philosophie',                'Literature & philosophy',          8);

insert into public.level_streams (level_id, stream_id)
select l.id, s.id from public.levels l join public.streams s on s.code in ('TCST', 'TCL') where l.code = '1AS'
union all
select l.id, s.id from public.levels l join public.streams s on s.code in ('SE', 'M', 'TM', 'GE', 'LE', 'LP') where l.code in ('2AS', '3AS');

insert into public.subjects (code, name_ar, name_fr, name_en, color, icon, sort_order) values
  ('math',    'الرياضيات',        'Mathématiques',     'Mathematics',       '#1e3a8a', 'sigma', 1),
  ('physics', 'العلوم الفيزيائية', 'Sciences physiques', 'Physical sciences', '#0f766e', 'atom',  2);

-- Mathematics: every level and stream. Physics: middle school and scientific
-- streams. Administrators can adjust this mapping from the dashboard.
insert into public.level_subjects (level_id, stream_id, subject_id)
select l.id, null, sub.id from public.levels l, public.subjects sub
where sub.code = 'math' and l.cycle = 'middle'
union all
select ls.level_id, ls.stream_id, sub.id from public.level_streams ls, public.subjects sub
where sub.code = 'math'
union all
select l.id, null, sub.id from public.levels l, public.subjects sub
where sub.code = 'physics' and l.cycle = 'middle'
union all
select ls.level_id, ls.stream_id, sub.id
from public.level_streams ls join public.streams s on s.id = ls.stream_id, public.subjects sub
where sub.code = 'physics' and s.code in ('TCST', 'SE', 'M', 'TM');

-- -----------------------------------------------------------------------------
-- Students & teachers
-- -----------------------------------------------------------------------------
create table public.student_profiles (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  level_id uuid references public.levels (id) on delete set null,
  stream_id uuid references public.streams (id) on delete set null,
  school_name text check (char_length(school_name) <= 200),
  leaderboard_visibility public.leaderboard_visibility not null default 'anonymous',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index student_profiles_level_idx on public.student_profiles (level_id, stream_id);
create trigger student_profiles_set_updated_at before update on public.student_profiles
  for each row execute function public.set_updated_at();

create table public.teacher_profiles (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 2 and 120),
  headline text check (char_length(headline) <= 200),
  bio text check (char_length(bio) <= 5000),
  avatar_path text check (char_length(avatar_path) <= 300),
  years_experience smallint check (years_experience between 0 and 60),
  is_public boolean not null default true,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index teacher_profiles_name_trgm_idx on public.teacher_profiles using gin (display_name extensions.gin_trgm_ops);
create trigger teacher_profiles_set_updated_at before update on public.teacher_profiles
  for each row execute function public.set_updated_at();

create table public.teacher_subjects (
  teacher_id uuid not null references public.teacher_profiles (user_id) on delete cascade,
  subject_id uuid not null references public.subjects (id) on delete cascade,
  primary key (teacher_id, subject_id)
);
create index teacher_subjects_subject_idx on public.teacher_subjects (subject_id);

create table public.teacher_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  subject_ids uuid[] not null default '{}' check (cardinality(subject_ids) <= 5),
  qualifications text check (char_length(qualifications) <= 3000),
  motivation text check (char_length(motivation) <= 3000),
  years_experience smallint check (years_experience between 0 and 60),
  status public.application_status not null default 'pending',
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  review_note text check (char_length(review_note) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index teacher_applications_one_pending on public.teacher_applications (user_id) where status = 'pending';
create index teacher_applications_status_idx on public.teacher_applications (status, created_at);
create trigger teacher_applications_set_updated_at before update on public.teacher_applications
  for each row execute function public.set_updated_at();
create trigger audit_teacher_applications
  after update of status on public.teacher_applications
  for each row when (old.status is distinct from new.status)
  execute function private.audit_row_change('id');

-- -----------------------------------------------------------------------------
-- New user bootstrap: profile + student role, or a pending teacher
-- application. User-supplied metadata can only *request* the teacher role;
-- it never grants it.
-- -----------------------------------------------------------------------------
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  _name text := left(trim(coalesce(_meta ->> 'full_name', '')), 120);
  _locale text := coalesce(_meta ->> 'locale', 'ar');
  _account_type text := coalesce(_meta ->> 'account_type', 'student');
  _level uuid;
  _stream uuid;
begin
  if _locale not in ('ar', 'fr', 'en') then
    _locale := 'ar';
  end if;

  insert into public.profiles (id, full_name, email, preferred_locale)
  values (new.id, _name, new.email, _locale);

  if _account_type = 'teacher' then
    insert into public.teacher_applications (user_id) values (new.id);
  else
    insert into public.user_roles (user_id, role) values (new.id, 'student');
    select id into _level from public.levels where code = _meta ->> 'level_code' and is_active;
    select id into _stream from public.streams where code = _meta ->> 'stream_code' and is_active;
    if _stream is not null and not exists (
      select 1 from public.level_streams where level_id = _level and stream_id = _stream
    ) then
      _stream := null;
    end if;
    insert into public.student_profiles (user_id, level_id, stream_id)
    values (new.id, _level, _stream);
  end if;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

create or replace function private.sync_user_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set email = new.email where id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function private.sync_user_email();

-- -----------------------------------------------------------------------------
-- Teacher application review
-- -----------------------------------------------------------------------------
create or replace function public.review_teacher_application(
  _application_id uuid, _approve boolean, _note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _app public.teacher_applications%rowtype;
  _name text;
begin
  if not public.has_permission('teachers.approve') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select * into _app from public.teacher_applications where id = _application_id for update;
  if not found then
    raise exception 'Application not found' using errcode = 'P0002';
  end if;
  if _app.status <> 'pending' then
    raise exception 'Application already reviewed' using errcode = '22023';
  end if;

  update public.teacher_applications
     set status = case when _approve then 'approved'::public.application_status else 'rejected'::public.application_status end,
         reviewed_by = (select auth.uid()),
         reviewed_at = now(),
         review_note = left(_note, 1000)
   where id = _application_id;

  if _approve then
    select coalesce(nullif(full_name, ''), 'Teacher') into _name from public.profiles where id = _app.user_id;
    insert into public.user_roles (user_id, role) values (_app.user_id, 'teacher') on conflict do nothing;
    insert into public.teacher_profiles (user_id, display_name, years_experience)
    values (_app.user_id, _name, _app.years_experience)
    on conflict (user_id) do nothing;
    insert into public.teacher_subjects (teacher_id, subject_id)
    select _app.user_id, s.id from public.subjects s where s.id = any (_app.subject_ids)
    on conflict do nothing;
  end if;
end;
$$;
revoke execute on function public.review_teacher_application(uuid, boolean, text) from public, anon;
grant execute on function public.review_teacher_application(uuid, boolean, text) to authenticated, service_role;

-- Names/avatars for a set of users (comment authors, leaderboard, messaging).
-- Exposes no contact data; UUIDs are unguessable so this cannot enumerate users.
create or replace function public.get_public_profiles(_ids uuid[])
returns table (id uuid, display_name text, avatar_path text, is_teacher boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id,
         coalesce(tp.display_name, nullif(p.full_name, ''), '—') as display_name,
         coalesce(tp.avatar_path, p.avatar_path) as avatar_path,
         tp.user_id is not null as is_teacher
  from public.profiles p
  left join public.teacher_profiles tp on tp.user_id = p.id
  where p.id = any (_ids[1:200]);
$$;
revoke execute on function public.get_public_profiles(uuid[]) from public, anon;
grant execute on function public.get_public_profiles(uuid[]) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Row Level Security & privileges
-- -----------------------------------------------------------------------------
alter table public.levels enable row level security;
alter table public.streams enable row level security;
alter table public.level_streams enable row level security;
alter table public.subjects enable row level security;
alter table public.level_subjects enable row level security;
alter table public.chapters enable row level security;
alter table public.chapter_streams enable row level security;
alter table public.student_profiles enable row level security;
alter table public.teacher_profiles enable row level security;
alter table public.teacher_subjects enable row level security;
alter table public.teacher_applications enable row level security;

revoke all on public.levels, public.streams, public.level_streams, public.subjects,
  public.level_subjects, public.chapters, public.chapter_streams, public.student_profiles,
  public.teacher_profiles, public.teacher_subjects, public.teacher_applications
  from anon, authenticated;

-- Curriculum: public read of active rows; writes need curriculum.manage.
grant select on public.levels, public.streams, public.level_streams, public.subjects,
  public.level_subjects, public.chapters, public.chapter_streams to anon, authenticated;
grant insert, update, delete on public.levels, public.streams, public.level_streams, public.subjects,
  public.level_subjects, public.chapters, public.chapter_streams to authenticated;

create policy levels_read on public.levels for select to anon, authenticated
  using (is_active or public.has_permission('curriculum.manage'));
create policy streams_read on public.streams for select to anon, authenticated
  using (is_active or public.has_permission('curriculum.manage'));
create policy subjects_read on public.subjects for select to anon, authenticated
  using (is_active or public.has_permission('curriculum.manage'));
create policy chapters_read on public.chapters for select to anon, authenticated
  using (is_published or public.has_permission('curriculum.manage'));
create policy level_streams_read on public.level_streams for select to anon, authenticated using (true);
create policy level_subjects_read on public.level_subjects for select to anon, authenticated using (true);
create policy chapter_streams_read on public.chapter_streams for select to anon, authenticated using (true);

create policy levels_write on public.levels for all to authenticated
  using (public.has_permission('curriculum.manage')) with check (public.has_permission('curriculum.manage'));
create policy streams_write on public.streams for all to authenticated
  using (public.has_permission('curriculum.manage')) with check (public.has_permission('curriculum.manage'));
create policy level_streams_write on public.level_streams for all to authenticated
  using (public.has_permission('curriculum.manage')) with check (public.has_permission('curriculum.manage'));
create policy subjects_write on public.subjects for all to authenticated
  using (public.has_permission('curriculum.manage')) with check (public.has_permission('curriculum.manage'));
create policy level_subjects_write on public.level_subjects for all to authenticated
  using (public.has_permission('curriculum.manage')) with check (public.has_permission('curriculum.manage'));
create policy chapters_write on public.chapters for all to authenticated
  using (public.has_permission('curriculum.manage')) with check (public.has_permission('curriculum.manage'));
create policy chapter_streams_write on public.chapter_streams for all to authenticated
  using (public.has_permission('curriculum.manage')) with check (public.has_permission('curriculum.manage'));

-- student_profiles: owner edits level/stream/school/privacy; staff can read.
grant select on public.student_profiles to authenticated;
grant update (level_id, stream_id, school_name, leaderboard_visibility) on public.student_profiles to authenticated;
create policy student_profiles_select on public.student_profiles for select to authenticated
  using (user_id = (select auth.uid()) or public.has_permission('users.view'));
create policy student_profiles_update_own on public.student_profiles for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (stream_id is null or exists (
      select 1 from public.level_streams ls
      where ls.level_id = student_profiles.level_id and ls.stream_id = student_profiles.stream_id
    ))
  );

-- teacher_profiles: public when is_public; owner edits presentation fields.
grant select on public.teacher_profiles to anon, authenticated;
grant update (display_name, headline, bio, avatar_path, years_experience, is_public) on public.teacher_profiles to authenticated;
grant update (verified_at) on public.teacher_profiles to authenticated;
create policy teacher_profiles_select on public.teacher_profiles for select to anon, authenticated
  using (is_public or user_id = (select auth.uid()) or public.has_permission('users.view'));
create policy teacher_profiles_update_own on public.teacher_profiles for update to authenticated
  using (user_id = (select auth.uid()) or public.has_permission('teachers.approve'))
  with check (user_id = (select auth.uid()) or public.has_permission('teachers.approve'));

-- Only approvers may change verified_at (column grant is shared, so guard it).
create or replace function private.guard_teacher_verification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.verified_at is distinct from old.verified_at
     and (select auth.uid()) is not null
     and not public.has_permission('teachers.approve') then
    raise exception 'Only approvers can verify teachers' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger teacher_profiles_guard_verification before update on public.teacher_profiles
  for each row execute function private.guard_teacher_verification();

grant select on public.teacher_subjects to anon, authenticated;
grant insert, delete on public.teacher_subjects to authenticated;
create policy teacher_subjects_read on public.teacher_subjects for select to anon, authenticated using (true);
create policy teacher_subjects_write on public.teacher_subjects for all to authenticated
  using (teacher_id = (select auth.uid()) and public.has_role('teacher') or public.has_permission('teachers.approve'))
  with check (teacher_id = (select auth.uid()) and public.has_role('teacher') or public.has_permission('teachers.approve'));

-- teacher_applications: applicant sees/edits own pending application; approvers see all.
grant select on public.teacher_applications to authenticated;
grant insert (subject_ids, qualifications, motivation, years_experience) on public.teacher_applications to authenticated;
grant update (subject_ids, qualifications, motivation, years_experience) on public.teacher_applications to authenticated;
create policy teacher_applications_select on public.teacher_applications for select to authenticated
  using (user_id = (select auth.uid()) or public.has_permission('teachers.approve'));
create policy teacher_applications_insert on public.teacher_applications for insert to authenticated
  with check (user_id = (select auth.uid()) and not public.has_role('teacher'));
create policy teacher_applications_update_own on public.teacher_applications for update to authenticated
  using (user_id = (select auth.uid()) and status = 'pending')
  with check (user_id = (select auth.uid()) and status = 'pending');
