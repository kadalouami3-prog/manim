-- =============================================================================
-- ACADEMY DZ — Migration 05: Courses, lessons, resources, exam archive,
-- enrollments and content-access rules.
--
-- Protection model: lesson *metadata* (title, duration) is visible in a
-- published course outline; lesson *content* (body, video reference) lives in
-- lesson_contents and is only readable by users who may access the course.
-- =============================================================================

create table public.courses (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null default auth.uid() references public.profiles (id) on delete restrict,
  subject_id uuid not null references public.subjects (id) on delete restrict,
  level_id uuid not null references public.levels (id) on delete restrict,
  title text not null check (char_length(title) between 3 and 200),
  subtitle text check (char_length(subtitle) <= 300),
  description text check (char_length(description) <= 20000),
  cover_path text check (char_length(cover_path) <= 300),
  exam_track public.exam_track not null default 'none',
  access_type public.course_access not null default 'free',
  included_in_subscription boolean not null default true,
  price_dzd integer check (price_dzd is null or price_dzd between 0 and 1000000),
  status public.content_status not null default 'draft',
  published_at timestamptz,
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  search_vector tsvector generated always as (
    public.build_search_vector(title, coalesce(subtitle, '') || ' ' || public.text_array_to_string(tags), description)
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (access_type = 'premium' or price_dzd is null)
);
create index courses_catalog_idx on public.courses (status, level_id, subject_id);
create index courses_teacher_idx on public.courses (teacher_id);
create index courses_search_idx on public.courses using gin (search_vector);
create index courses_title_trgm_idx on public.courses using gin (title extensions.gin_trgm_ops);
create trigger courses_set_updated_at before update on public.courses for each row execute function public.set_updated_at();

create table public.course_streams (
  course_id uuid not null references public.courses (id) on delete cascade,
  stream_id uuid not null references public.streams (id) on delete cascade,
  primary key (course_id, stream_id)
);
create index course_streams_stream_idx on public.course_streams (stream_id);

create table public.course_sections (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, course_id)
);
create index course_sections_course_idx on public.course_sections (course_id, sort_order);
create trigger course_sections_set_updated_at before update on public.course_sections for each row execute function public.set_updated_at();

create table public.lessons (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses (id) on delete cascade,
  section_id uuid,
  chapter_id uuid references public.chapters (id) on delete set null,
  title text not null check (char_length(title) between 1 and 200),
  summary text check (char_length(summary) <= 2000),
  duration_seconds integer check (duration_seconds between 0 and 86400),
  has_video boolean not null default false,
  is_free_preview boolean not null default false,
  sort_order smallint not null default 0,
  status public.content_status not null default 'draft',
  published_at timestamptz,
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  search_vector tsvector generated always as (
    public.build_search_vector(title, public.text_array_to_string(tags), summary)
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, course_id),
  foreign key (section_id, course_id) references public.course_sections (id, course_id) on delete set null (section_id)
);
create index lessons_course_idx on public.lessons (course_id, sort_order);
create index lessons_chapter_idx on public.lessons (chapter_id);
create index lessons_search_idx on public.lessons using gin (search_vector);
create trigger lessons_set_updated_at before update on public.lessons for each row execute function public.set_updated_at();

create table public.lesson_contents (
  lesson_id uuid primary key references public.lessons (id) on delete cascade,
  body text check (char_length(body) <= 200000),
  video_provider public.video_provider,
  video_ref text check (char_length(video_ref) <= 500),
  updated_at timestamptz not null default now(),
  check ((video_provider is null) = (video_ref is null))
);
create trigger lesson_contents_set_updated_at before update on public.lesson_contents for each row execute function public.set_updated_at();

create table public.resources (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses (id) on delete cascade,
  lesson_id uuid,
  title text not null check (char_length(title) between 1 and 200),
  description text check (char_length(description) <= 2000),
  kind public.resource_kind not null,
  storage_path text check (char_length(storage_path) <= 500),
  external_url text check (external_url ~ '^https://' and char_length(external_url) <= 1000),
  mime_type text check (char_length(mime_type) <= 100),
  size_bytes bigint check (size_bytes between 0 and 524288000),
  is_downloadable boolean not null default true,
  is_free_preview boolean not null default false,
  sort_order smallint not null default 0,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (num_nonnulls(storage_path, external_url) = 1),
  foreign key (lesson_id, course_id) references public.lessons (id, course_id) on delete cascade
);
create index resources_course_idx on public.resources (course_id, sort_order);
create index resources_lesson_idx on public.resources (lesson_id);
create unique index resources_storage_path_idx on public.resources (storage_path) where storage_path is not null;
create trigger resources_set_updated_at before update on public.resources for each row execute function public.set_updated_at();

-- Archive of past official papers (BEM, BAC, term tests) and their corrections.
create table public.exam_papers (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid not null references public.subjects (id) on delete restrict,
  level_id uuid not null references public.levels (id) on delete restrict,
  stream_id uuid references public.streams (id) on delete restrict,
  paper_type public.paper_type not null,
  year smallint not null check (year between 1980 and 2100),
  session_label text check (char_length(session_label) <= 100),
  title text not null check (char_length(title) between 3 and 200),
  paper_path text not null check (char_length(paper_path) <= 500),
  correction_path text check (char_length(correction_path) <= 500),
  access_type public.course_access not null default 'free',
  status public.content_status not null default 'draft',
  published_at timestamptz,
  uploaded_by uuid references public.profiles (id) on delete set null,
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  search_vector tsvector generated always as (
    public.build_search_vector(title, coalesce(session_label, '') || ' ' || year::text, public.text_array_to_string(tags))
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index exam_papers_browse_idx on public.exam_papers (status, level_id, subject_id, year desc);
create index exam_papers_search_idx on public.exam_papers using gin (search_vector);
create trigger exam_papers_set_updated_at before update on public.exam_papers for each row execute function public.set_updated_at();

create table public.enrollments (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  source public.enrollment_source not null,
  status public.enrollment_status not null default 'active',
  enrolled_at timestamptz not null default now(),
  expires_at timestamptz,
  granted_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (course_id, student_id)
);
create index enrollments_student_idx on public.enrollments (student_id, status);
create index enrollments_course_idx on public.enrollments (course_id, status);
create trigger enrollments_set_updated_at before update on public.enrollments for each row execute function public.set_updated_at();
create trigger audit_enrollments_grants after insert or update on public.enrollments
  for each row when (new.source in ('purchase', 'admin'))
  execute function private.audit_row_change('id');
create trigger audit_enrollments_revokes after delete on public.enrollments
  for each row when (old.source in ('purchase', 'admin'))
  execute function private.audit_row_change('id');

create table public.review_requests (
  id uuid primary key default gen_random_uuid(),
  course_id uuid references public.courses (id) on delete cascade,
  exam_paper_id uuid references public.exam_papers (id) on delete cascade,
  submitted_by uuid not null references public.profiles (id) on delete cascade,
  status public.application_status not null default 'pending',
  message text check (char_length(message) <= 2000),
  reviewer_id uuid references public.profiles (id) on delete set null,
  reviewer_note text check (char_length(reviewer_note) <= 2000),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  check (num_nonnulls(course_id, exam_paper_id) = 1)
);
create index review_requests_status_idx on public.review_requests (status, created_at);
create unique index review_requests_one_pending_course on public.review_requests (course_id) where status = 'pending' and course_id is not null;
create unique index review_requests_one_pending_paper on public.review_requests (exam_paper_id) where status = 'pending' and exam_paper_id is not null;

-- -----------------------------------------------------------------------------
-- Access functions
-- -----------------------------------------------------------------------------
create or replace function public.can_manage_course(_course_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.courses c
    where c.id = _course_id
      and (
        (c.teacher_id = (select auth.uid()) and public.has_role('teacher'))
        or public.has_permission('courses.manage_all')
      )
  );
$$;

create or replace function public.can_access_course(_course_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.courses c
    where c.id = _course_id
      and (
        (c.teacher_id = (select auth.uid()) and public.has_role('teacher'))
        or public.has_permission('courses.manage_all')
        or public.has_permission('courses.review')
        or (
          c.status = 'published'
          and (
            c.access_type = 'free'
            or (c.included_in_subscription and public.has_active_subscription(c.level_id))
            or exists (
              select 1 from public.enrollments e
              join public.profiles p on p.id = e.student_id and p.status = 'active'
              where e.course_id = c.id
                and e.student_id = (select auth.uid())
                and e.status = 'active'
                and e.source in ('purchase', 'admin')
                and (e.expires_at is null or e.expires_at > now())
            )
          )
        )
      )
  );
$$;

create or replace function public.can_view_lesson_content(_lesson_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.lessons l
    join public.courses c on c.id = l.course_id
    where l.id = _lesson_id
      and (
        public.can_manage_course(c.id)
        or public.has_permission('courses.review')
        or (
          l.status = 'published' and c.status = 'published'
          and (l.is_free_preview or public.can_access_course(c.id))
        )
      )
  );
$$;

-- Teachers may see progress of students enrolled in their own courses.
create or replace function public.is_teacher_of_student(_student_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.has_role('teacher') and exists (
    select 1 from public.enrollments e
    join public.courses c on c.id = e.course_id
    where e.student_id = _student_id and c.teacher_id = (select auth.uid())
  );
$$;

revoke execute on function public.can_manage_course(uuid) from public;
revoke execute on function public.can_access_course(uuid) from public;
revoke execute on function public.can_view_lesson_content(uuid) from public;
revoke execute on function public.is_teacher_of_student(uuid) from public;
grant execute on function public.can_manage_course(uuid) to anon, authenticated, service_role;
grant execute on function public.can_access_course(uuid) to anon, authenticated, service_role;
grant execute on function public.can_view_lesson_content(uuid) to anon, authenticated, service_role;
grant execute on function public.is_teacher_of_student(uuid) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Publishing workflow guards
-- -----------------------------------------------------------------------------
create or replace function private.review_required()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select (value #>> '{}')::boolean from public.platform_settings where key = 'content.require_review'), true);
$$;

-- Courses and exam papers: only reviewers can publish while review is required;
-- only managers can re-assign ownership.
create or replace function private.guard_publication()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _is_system boolean := (select auth.uid()) is null;
  _was_published boolean := false;
begin
  if tg_op = 'UPDATE' then
    _was_published := old.status = 'published';
  end if;

  if new.status = 'published' and not _was_published then
    if not _is_system and private.review_required() and not public.has_permission('courses.review') then
      raise exception 'Publishing requires approval by a content manager' using errcode = '42501';
    end if;
    new.published_at := coalesce(new.published_at, now());
  end if;

  if tg_table_name = 'courses' and tg_op = 'UPDATE' and not _is_system then
    if (to_jsonb(new) ->> 'teacher_id') is distinct from (to_jsonb(old) ->> 'teacher_id')
       and not public.has_permission('courses.manage_all') then
      raise exception 'Only managers can change the course teacher' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

create trigger courses_guard_publication before insert or update on public.courses
  for each row execute function private.guard_publication();
create trigger exam_papers_guard_publication before insert or update on public.exam_papers
  for each row execute function private.guard_publication();

create or replace function private.stamp_lesson_publication()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'published' and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end;
$$;
create trigger lessons_stamp_publication before insert or update on public.lessons
  for each row execute function private.stamp_lesson_publication();

-- -----------------------------------------------------------------------------
-- Workflow functions
-- -----------------------------------------------------------------------------
create or replace function public.submit_course_for_review(_course_id uuid, _message text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  _id uuid;
begin
  if not public.can_manage_course(_course_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update public.courses set status = 'pending_review'
   where id = _course_id and status in ('draft', 'archived', 'pending_review');
  if not found then
    raise exception 'Course cannot be submitted in its current state' using errcode = '22023';
  end if;
  insert into public.review_requests (course_id, submitted_by, message)
  values (_course_id, (select auth.uid()), left(_message, 2000))
  on conflict (course_id) where status = 'pending' and course_id is not null
  do update set message = excluded.message, created_at = now()
  returning id into _id;
  return _id;
end;
$$;

create or replace function public.review_course(_course_id uuid, _approve boolean, _note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_permission('courses.review') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update public.courses
     set status = case when _approve then 'published'::public.content_status else 'draft'::public.content_status end
   where id = _course_id and status = 'pending_review';
  if not found then
    raise exception 'Course is not awaiting review' using errcode = '22023';
  end if;
  update public.review_requests
     set status = case when _approve then 'approved'::public.application_status else 'rejected'::public.application_status end,
         reviewer_id = (select auth.uid()), reviewer_note = left(_note, 2000), reviewed_at = now()
   where course_id = _course_id and status = 'pending';
  perform private.write_audit(case when _approve then 'approve' else 'reject' end, 'courses', _course_id::text,
    jsonb_build_object('note', _note));
end;
$$;

-- Self-enrollment for free courses and courses covered by a subscription.
-- Paid enrollments are only created by payment verification.
create or replace function public.enroll_in_course(_course_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := (select auth.uid());
  _course public.courses%rowtype;
  _source public.enrollment_source;
  _id uuid;
begin
  if _uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  select * into _course from public.courses where id = _course_id and status = 'published';
  if not found then
    raise exception 'Course not found' using errcode = 'P0002';
  end if;
  if _course.access_type = 'free' then
    _source := 'free';
  elsif _course.included_in_subscription and public.has_active_subscription(_course.level_id) then
    _source := 'subscription';
  else
    raise exception 'This course requires a subscription or purchase' using errcode = '42501';
  end if;

  insert into public.enrollments (course_id, student_id, source)
  values (_course_id, _uid, _source)
  on conflict (course_id, student_id) do update
    set status = 'active',
        source = case when public.enrollments.source in ('purchase', 'admin') then public.enrollments.source else excluded.source end
  returning id into _id;
  return _id;
end;
$$;

revoke execute on function public.submit_course_for_review(uuid, text) from public, anon;
revoke execute on function public.review_course(uuid, boolean, text) from public, anon;
revoke execute on function public.enroll_in_course(uuid) from public, anon;
grant execute on function public.submit_course_for_review(uuid, text) to authenticated, service_role;
grant execute on function public.review_course(uuid, boolean, text) to authenticated, service_role;
grant execute on function public.enroll_in_course(uuid) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Row Level Security & privileges
-- -----------------------------------------------------------------------------
alter table public.courses enable row level security;
alter table public.course_streams enable row level security;
alter table public.course_sections enable row level security;
alter table public.lessons enable row level security;
alter table public.lesson_contents enable row level security;
alter table public.resources enable row level security;
alter table public.exam_papers enable row level security;
alter table public.enrollments enable row level security;
alter table public.review_requests enable row level security;

revoke all on public.courses, public.course_streams, public.course_sections, public.lessons,
  public.lesson_contents, public.resources, public.exam_papers, public.enrollments,
  public.review_requests from anon, authenticated;

-- courses
grant select on public.courses to anon, authenticated;
grant insert (teacher_id, subject_id, level_id, title, subtitle, description, cover_path, exam_track,
  access_type, included_in_subscription, price_dzd, status, tags) on public.courses to authenticated;
grant update (teacher_id, subject_id, level_id, title, subtitle, description, cover_path, exam_track,
  access_type, included_in_subscription, price_dzd, status, tags) on public.courses to authenticated;
grant delete on public.courses to authenticated;
create policy courses_select on public.courses for select to anon, authenticated
  using (
    status = 'published'
    or teacher_id = (select auth.uid())
    or public.has_permission('courses.manage_all')
    or public.has_permission('courses.review')
  );
create policy courses_insert on public.courses for insert to authenticated
  with check (
    (teacher_id = (select auth.uid()) and public.has_permission('courses.create'))
    or public.has_permission('courses.manage_all')
  );
create policy courses_update on public.courses for update to authenticated
  using (public.can_manage_course(id))
  with check (public.can_manage_course(id));
create policy courses_delete on public.courses for delete to authenticated
  using (
    public.has_permission('courses.manage_all')
    or (teacher_id = (select auth.uid()) and public.has_role('teacher') and status = 'draft')
  );

-- course_streams / course_sections follow the parent course
grant select on public.course_streams, public.course_sections to anon, authenticated;
grant insert, update, delete on public.course_streams, public.course_sections to authenticated;
create policy course_streams_select on public.course_streams for select to anon, authenticated
  using (exists (select 1 from public.courses c where c.id = course_id));
create policy course_streams_write on public.course_streams for all to authenticated
  using (public.can_manage_course(course_id)) with check (public.can_manage_course(course_id));
create policy course_sections_select on public.course_sections for select to anon, authenticated
  using (exists (select 1 from public.courses c where c.id = course_id));
create policy course_sections_write on public.course_sections for all to authenticated
  using (public.can_manage_course(course_id)) with check (public.can_manage_course(course_id));

-- lessons: outline visible for visible courses; drafts only to managers
grant select on public.lessons to anon, authenticated;
grant insert, update, delete on public.lessons to authenticated;
create policy lessons_select on public.lessons for select to anon, authenticated
  using (
    (status = 'published' and exists (select 1 from public.courses c where c.id = course_id and c.status = 'published'))
    or public.can_manage_course(course_id)
    or public.has_permission('courses.review')
  );
create policy lessons_write on public.lessons for all to authenticated
  using (public.can_manage_course(course_id)) with check (public.can_manage_course(course_id));

-- lesson_contents: the protected part
grant select on public.lesson_contents to anon, authenticated;
grant insert, update, delete on public.lesson_contents to authenticated;
create policy lesson_contents_select on public.lesson_contents for select to anon, authenticated
  using (public.can_view_lesson_content(lesson_id));
create policy lesson_contents_write on public.lesson_contents for all to authenticated
  using (exists (select 1 from public.lessons l where l.id = lesson_id and public.can_manage_course(l.course_id)))
  with check (exists (select 1 from public.lessons l where l.id = lesson_id and public.can_manage_course(l.course_id)));

-- resources: metadata visible like lessons; file access is checked again in storage policies
grant select on public.resources to anon, authenticated;
grant insert, update, delete on public.resources to authenticated;
create policy resources_select on public.resources for select to anon, authenticated
  using (
    public.can_manage_course(course_id)
    or (is_free_preview and exists (select 1 from public.courses c where c.id = course_id and c.status = 'published'))
    or public.can_access_course(course_id)
  );
create policy resources_write on public.resources for all to authenticated
  using (public.can_manage_course(course_id)) with check (public.can_manage_course(course_id));

-- exam_papers
grant select on public.exam_papers to anon, authenticated;
grant insert (subject_id, level_id, stream_id, paper_type, year, session_label, title, paper_path,
  correction_path, access_type, status, tags) on public.exam_papers to authenticated;
grant update (subject_id, level_id, stream_id, paper_type, year, session_label, title, paper_path,
  correction_path, access_type, status, tags) on public.exam_papers to authenticated;
grant delete on public.exam_papers to authenticated;
alter table public.exam_papers alter column uploaded_by set default auth.uid();
create policy exam_papers_select on public.exam_papers for select to anon, authenticated
  using (status = 'published' or uploaded_by = (select auth.uid()) or public.has_permission('courses.manage_all'));
create policy exam_papers_insert on public.exam_papers for insert to authenticated
  with check (
    (uploaded_by = (select auth.uid()) and public.has_permission('courses.create'))
    or public.has_permission('courses.manage_all')
  );
create policy exam_papers_update on public.exam_papers for update to authenticated
  using ((uploaded_by = (select auth.uid()) and public.has_permission('courses.create')) or public.has_permission('courses.manage_all'))
  with check ((uploaded_by = (select auth.uid()) and public.has_permission('courses.create')) or public.has_permission('courses.manage_all'));
create policy exam_papers_delete on public.exam_papers for delete to authenticated
  using ((uploaded_by = (select auth.uid()) and status = 'draft') or public.has_permission('courses.manage_all'));

-- enrollments: created through enroll_in_course / payment verification
grant select on public.enrollments to authenticated;
grant update (status) on public.enrollments to authenticated;
create policy enrollments_select on public.enrollments for select to authenticated
  using (
    student_id = (select auth.uid())
    or public.can_manage_course(course_id)
    or public.has_permission('payments.view')
  );
-- Students may cancel their own free/subscription enrollment (unenroll).
create policy enrollments_cancel_own on public.enrollments for update to authenticated
  using (student_id = (select auth.uid()) and source in ('free', 'subscription'))
  with check (student_id = (select auth.uid()) and source in ('free', 'subscription') and status in ('active', 'cancelled'));

-- review_requests
grant select on public.review_requests to authenticated;
create policy review_requests_select on public.review_requests for select to authenticated
  using (submitted_by = (select auth.uid()) or public.has_permission('courses.review'));
