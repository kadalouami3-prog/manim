-- =============================================================================
-- Course builder: atomic reordering of a course outline and review
-- notifications for teachers.
-- =============================================================================

-- Reorders the sections of a course. _ids must list exactly its sections.
create or replace function public.reorder_course_sections(_course_id uuid, _ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _n integer := coalesce(array_length(_ids, 1), 0);
begin
  if not public.can_manage_course(_course_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if (select count(distinct u.id) from unnest(_ids) as u(id)) <> _n
     or (select count(*) from public.course_sections s where s.course_id = _course_id) <> _n
     or exists (
       select 1 from unnest(_ids) as u(id)
       where not exists (select 1 from public.course_sections s where s.id = u.id and s.course_id = _course_id)
     ) then
    raise exception 'The list does not match the sections of this course' using errcode = '22023';
  end if;
  update public.course_sections s
     set sort_order = u.ord - 1
    from unnest(_ids) with ordinality as u(id, ord)
   where s.id = u.id and s.sort_order is distinct from (u.ord - 1)::smallint;
end;
$$;

-- Reorders the lessons of one section (or the lessons without a section when
-- _section_id is null). _ids must list exactly those lessons.
create or replace function public.reorder_course_lessons(_course_id uuid, _section_id uuid, _ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _n integer := coalesce(array_length(_ids, 1), 0);
begin
  if not public.can_manage_course(_course_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if (select count(distinct u.id) from unnest(_ids) as u(id)) <> _n
     or (select count(*) from public.lessons l
          where l.course_id = _course_id and l.section_id is not distinct from _section_id) <> _n
     or exists (
       select 1 from unnest(_ids) as u(id)
       where not exists (
         select 1 from public.lessons l
         where l.id = u.id and l.course_id = _course_id and l.section_id is not distinct from _section_id
       )
     ) then
    raise exception 'The list does not match the lessons of this section' using errcode = '22023';
  end if;
  update public.lessons l
     set sort_order = u.ord - 1
    from unnest(_ids) with ordinality as u(id, ord)
   where l.id = u.id and l.sort_order is distinct from (u.ord - 1)::smallint;
end;
$$;

revoke all on function public.reorder_course_sections(uuid, uuid[]) from public, anon;
revoke all on function public.reorder_course_lessons(uuid, uuid, uuid[]) from public, anon;
grant execute on function public.reorder_course_sections(uuid, uuid[]) to authenticated, service_role;
grant execute on function public.reorder_course_lessons(uuid, uuid, uuid[]) to authenticated, service_role;

-- Review decisions now notify the teacher (in-app notification with the note).
create or replace function public.review_course(_course_id uuid, _approve boolean, _note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _course public.courses%rowtype;
begin
  if not public.has_permission('courses.review') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  update public.courses
     set status = case when _approve then 'published'::public.content_status else 'draft'::public.content_status end
   where id = _course_id and status = 'pending_review'
  returning * into _course;
  if not found then
    raise exception 'Course is not awaiting review' using errcode = '22023';
  end if;
  update public.review_requests
     set status = case when _approve then 'approved'::public.application_status else 'rejected'::public.application_status end,
         reviewer_id = (select auth.uid()), reviewer_note = left(_note, 2000), reviewed_at = now()
   where course_id = _course_id and status = 'pending';
  perform private.write_audit(case when _approve then 'approve' else 'reject' end, 'courses', _course_id::text,
    jsonb_build_object('note', _note));
  insert into public.notifications (user_id, kind, title, body, link, data)
  values (
    _course.teacher_id,
    case when _approve then 'course_approved' else 'course_rejected' end,
    left(case when _approve then 'تمت الموافقة على دورتك: ' else 'دورتك تحتاج إلى تعديلات: ' end || _course.title, 200),
    left(nullif(trim(_note), ''), 2000),
    '/dashboard/teacher/courses/' || _course_id::text,
    jsonb_build_object('course_id', _course_id)
  );
end;
$$;

-- Teachers need to know whether publishing goes through review (it changes
-- the button they see); the value is not sensitive.
update public.platform_settings set is_public = true where key = 'content.require_review';

-- Catalogue search: words are normalised exactly like the stored search
-- vectors (Arabic letter variants folded) and matched as prefixes, so
-- "الدوال الاس" finds "الدوال الأسية". Runs with the caller's rights: RLS
-- still hides unpublished courses.
create or replace function public.search_courses(_q text)
returns setof public.courses
language sql
stable
security invoker
set search_path = ''
as $$
  with words as (
    select w
    from regexp_split_to_table(
      regexp_replace(public.normalize_search_text(left(coalesce(_q, ''), 200)), '[!-/:-@\[-`{-~،؛؟«»]+', ' ', 'g'),
      '\s+'
    ) as w
    where w <> ''
    limit 8
  ),
  q as (
    select to_tsquery('simple', string_agg(quote_literal(w) || ':*', ' & ')) as query from words
  )
  select c.*
  from public.courses c, q
  where q.query is not null and c.search_vector @@ q.query
  order by ts_rank(c.search_vector, q.query) desc, c.published_at desc nulls last;
$$;

revoke all on function public.search_courses(text) from public;
grant execute on function public.search_courses(text) to anon, authenticated, service_role;
