-- =============================================================================
-- ACADEMY DZ — Analytics (phase 8)
--
-- Aggregate figures computed live from the real tables: no stored or invented
-- statistics. Only counts, sums and averages leave these functions, plus
-- course titles and curriculum names; no student is identifiable.
--
--   platform_analytics(days)   staff with `analytics.view` (super admin,
--                              content managers); money figures only with
--                              `payments.view`.
--   teacher_analytics(days)    a teacher's own courses.
--   course_lesson_funnel(id)   per-lesson reach of one course (its manager
--                              or analytics staff).
--
-- Periods are 7, 30 or 90 days ending today, in Algiers time; 90-day series
-- are grouped by week so a phone screen stays readable.
-- =============================================================================

-- Range scans used by the analytics queries.
create index if not exists enrollments_enrolled_at_idx on public.enrollments (enrolled_at);
create index if not exists lesson_progress_completed_at_idx on public.lesson_progress (completed_at) where completed_at is not null;
create index if not exists exam_attempts_submitted_at_idx on public.exam_attempts (submitted_at) where submitted_at is not null;
create index if not exists payments_paid_at_idx on public.payments (paid_at) where status = 'paid';

-- Bucket start (day, or week from the period start) for a date.
create or replace function private.analytics_bucket(_d date, _from date, _step integer)
returns date
language sql
immutable
set search_path = ''
as $$
  select _from + ((_d - _from) / _step) * _step;
$$;

create or replace function private.analytics_check_range(_days integer)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if _days is null or _days not in (7, 30, 90) then
    raise exception 'invalid_range' using errcode = '22023';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Platform analytics
-- -----------------------------------------------------------------------------
create or replace function public.platform_analytics(_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _today constant date := private.local_today();
  _from date;
  _prev date;
  _from_ts timestamptz;
  _prev_ts timestamptz;
  _step integer;
  _money boolean := public.has_permission('payments.view');
  _series jsonb;
  _totals jsonb;
  _snapshot jsonb;
  _levels jsonb;
  _wilayas jsonb;
  _courses jsonb;
  _methods jsonb;
  _plans jsonb;
begin
  if not public.has_permission('analytics.view') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  perform private.analytics_check_range(_days);
  _from := _today - (_days - 1);
  _prev := _from - _days;
  _from_ts := _from::timestamp at time zone 'Africa/Algiers';
  _prev_ts := _prev::timestamp at time zone 'Africa/Algiers';
  _step := case when _days > 31 then 7 else 1 end;

  with buckets as (
    select (_from + g)::date as start from generate_series(0, _days - 1, _step) g
  ),
  signups as (
    select private.analytics_bucket((p.created_at at time zone 'Africa/Algiers')::date, _from, _step) as start, count(*) as n
    from public.profiles p where p.created_at >= _from_ts group by 1
  ),
  activity as (
    select private.analytics_bucket(a.activity_date, _from, _step) as start,
           count(distinct a.user_id) as active, sum(a.lessons_completed) as lessons
    from public.daily_activity a where a.activity_date >= _from group by 1
  ),
  exams as (
    select private.analytics_bucket((x.submitted_at at time zone 'Africa/Algiers')::date, _from, _step) as start, count(*) as n
    from public.exam_attempts x where x.submitted_at >= _from_ts group by 1
  ),
  revenue as (
    select private.analytics_bucket((pay.paid_at at time zone 'Africa/Algiers')::date, _from, _step) as start, sum(pay.total_dzd) as total
    from public.payments pay where pay.status = 'paid' and pay.paid_at >= _from_ts and _money group by 1
  )
  select jsonb_agg(jsonb_build_object(
           'start', b.start,
           'signups', coalesce(s.n, 0),
           'active', coalesce(a.active, 0),
           'lessons', coalesce(a.lessons, 0),
           'exams', coalesce(e.n, 0),
           'revenue', case when _money then coalesce(r.total, 0) end
         ) order by b.start)
    into _series
  from buckets b
  left join signups s on s.start = b.start
  left join activity a on a.start = b.start
  left join exams e on e.start = b.start
  left join revenue r on r.start = b.start;

  select jsonb_build_object(
    'new_users', (select count(*) from public.profiles p where p.created_at >= _from_ts),
    'new_users_prev', (select count(*) from public.profiles p where p.created_at >= _prev_ts and p.created_at < _from_ts),
    'active_learners', (select count(distinct a.user_id) from public.daily_activity a where a.activity_date >= _from),
    'active_learners_prev', (select count(distinct a.user_id) from public.daily_activity a where a.activity_date >= _prev and a.activity_date < _from),
    'enrollments', (select count(*) from public.enrollments e where e.enrolled_at >= _from_ts),
    'enrollments_prev', (select count(*) from public.enrollments e where e.enrolled_at >= _prev_ts and e.enrolled_at < _from_ts),
    'lessons', (select coalesce(sum(a.lessons_completed), 0) from public.daily_activity a where a.activity_date >= _from),
    'lessons_prev', (select coalesce(sum(a.lessons_completed), 0) from public.daily_activity a where a.activity_date >= _prev and a.activity_date < _from),
    'exams', (select count(*) from public.exam_attempts x where x.submitted_at >= _from_ts),
    'exams_prev', (select count(*) from public.exam_attempts x where x.submitted_at >= _prev_ts and x.submitted_at < _from_ts),
    'avg_score', (select round(avg(x.score * 100 / x.max_score), 1) from public.exam_attempts x
                  where x.status = 'graded' and x.max_score > 0 and x.submitted_at >= _from_ts),
    'revenue', case when _money then (select coalesce(sum(pay.total_dzd), 0) from public.payments pay
                                      where pay.status = 'paid' and pay.paid_at >= _from_ts) end,
    'revenue_prev', case when _money then (select coalesce(sum(pay.total_dzd), 0) from public.payments pay
                                           where pay.status = 'paid' and pay.paid_at >= _prev_ts and pay.paid_at < _from_ts) end,
    'payments', case when _money then (select count(*) from public.payments pay
                                       where pay.status = 'paid' and pay.paid_at >= _from_ts) end
  ) into _totals;

  select jsonb_build_object(
    'users', (select count(*) from public.profiles),
    'students', (select count(*) from public.user_roles ur where ur.role = 'student'),
    'teachers', (select count(*) from public.user_roles ur where ur.role = 'teacher'),
    'published_courses', (select count(*) from public.courses c where c.status = 'published'),
    'active_subscribers', case when _money then (select count(distinct s.user_id) from public.subscriptions s
                                                 where s.status = 'active' and s.starts_at <= now() and s.ends_at > now()) end
  ) into _snapshot;

  -- Students per level (curriculum order), then the ten wilayas with most students.
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', l.id, 'name_ar', l.name_ar, 'name_fr', l.name_fr, 'name_en', l.name_en, 'students', coalesce(c.n, 0)
         ) order by l.sort_order), '[]'::jsonb)
    into _levels
  from public.levels l
  left join (
    select sp.level_id, count(*) as n
    from public.student_profiles sp
    join public.user_roles ur on ur.user_id = sp.user_id and ur.role = 'student'
    group by sp.level_id
  ) c on c.level_id = l.id
  where l.is_active;

  select coalesce(jsonb_agg(jsonb_build_object('code', w.code, 'name_ar', w.name_ar, 'name_fr', w.name_fr, 'students', t.n)
                            order by t.n desc, w.code), '[]'::jsonb)
    into _wilayas
  from (
    select p.wilaya_code, count(*) as n
    from public.profiles p
    join public.user_roles ur on ur.user_id = p.id and ur.role = 'student'
    where p.wilaya_code is not null
    group by p.wilaya_code
    order by count(*) desc, p.wilaya_code
    limit 10
  ) t
  join public.wilayas w on w.code = t.wilaya_code;

  -- Five courses with most new enrolments in the period.
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', c.id, 'title', c.title, 'enrollments', t.n,
           'active', (select count(*) from public.enrollments e where e.course_id = c.id and e.status = 'active'),
           'lessons_completed', (select count(*) from public.lesson_progress lp
                                 where lp.course_id = c.id and lp.completed_at >= _from_ts)
         ) order by t.n desc, c.title), '[]'::jsonb)
    into _courses
  from (
    select e.course_id, count(*) as n
    from public.enrollments e
    where e.enrolled_at >= _from_ts
    group by e.course_id
    order by count(*) desc
    limit 5
  ) t
  join public.courses c on c.id = t.course_id;

  if _money then
    select coalesce(jsonb_agg(jsonb_build_object('method', t.method, 'count', t.n, 'total', t.total) order by t.total desc), '[]'::jsonb)
      into _methods
    from (
      select pay.method, count(*) as n, sum(pay.total_dzd) as total
      from public.payments pay
      where pay.status = 'paid' and pay.paid_at >= _from_ts
      group by pay.method
    ) t;

    select coalesce(jsonb_agg(jsonb_build_object('id', sp.id, 'name_ar', sp.name_ar, 'name_fr', sp.name_fr, 'name_en', sp.name_en,
                                                 'subscribers', t.n) order by t.n desc), '[]'::jsonb)
      into _plans
    from (
      select s.plan_id, count(distinct s.user_id) as n
      from public.subscriptions s
      where s.status = 'active' and s.starts_at <= now() and s.ends_at > now()
      group by s.plan_id
    ) t
    join public.subscription_plans sp on sp.id = t.plan_id;
  end if;

  return jsonb_build_object(
    'days', _days,
    'from', _from,
    'to', _today,
    'bucket', case when _step = 7 then 'week' else 'day' end,
    'money', _money,
    'series', coalesce(_series, '[]'::jsonb),
    'totals', _totals,
    'snapshot', _snapshot,
    'levels', _levels,
    'wilayas', _wilayas,
    'top_courses', _courses,
    'payment_methods', _methods,
    'plans', _plans
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- Teacher analytics: the caller's own courses.
-- -----------------------------------------------------------------------------
create or replace function public.teacher_analytics(_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _uid constant uuid := (select auth.uid());
  _today constant date := private.local_today();
  _from date;
  _from_ts timestamptz;
  _prev_ts timestamptz;
  _step integer;
  _courses jsonb;
  _series jsonb;
  _totals jsonb;
begin
  if not public.has_role('teacher') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  perform private.analytics_check_range(_days);
  _from := _today - (_days - 1);
  _from_ts := _from::timestamp at time zone 'Africa/Algiers';
  _prev_ts := (_from - _days)::timestamp at time zone 'Africa/Algiers';
  _step := case when _days > 31 then 7 else 1 end;

  with mine as (
    select c.id, c.title, c.status from public.courses c where c.teacher_id = _uid
  ),
  lesson_counts as (
    select l.course_id, count(*) as n
    from public.lessons l join mine m on m.id = l.course_id
    where l.status = 'published'
    group by l.course_id
  ),
  progress as (
    select e.course_id,
           (select count(*) from public.lesson_progress lp
            join public.lessons l on l.id = lp.lesson_id and l.status = 'published'
            where lp.student_id = e.student_id and lp.course_id = e.course_id and lp.status = 'completed') as done
    from public.enrollments e join mine m on m.id = e.course_id
    where e.status = 'active'
  ),
  per_course as (
    select m.id, m.title, m.status, coalesce(lc.n, 0) as lessons,
           count(p.course_id) as students,
           count(p.course_id) filter (where coalesce(lc.n, 0) > 0 and p.done >= lc.n) as finished,
           -- least() ignores NULLs, so guard explicitly: no students or no lessons gives NULL, not 100%.
           round(avg(case when lc.n > 0 and p.done is not null then least(p.done::numeric / lc.n, 1) end) * 100) as avg_progress
    from mine m
    left join lesson_counts lc on lc.course_id = m.id
    left join progress p on p.course_id = m.id
    group by m.id, m.title, m.status, lc.n
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', pc.id, 'title', pc.title, 'status', pc.status, 'lessons', pc.lessons,
           'students', pc.students, 'finished', pc.finished, 'avg_progress', pc.avg_progress,
           'new_enrollments', (select count(*) from public.enrollments e where e.course_id = pc.id and e.enrolled_at >= _from_ts),
           'lessons_completed', (select count(*) from public.lesson_progress lp where lp.course_id = pc.id and lp.completed_at >= _from_ts),
           'exams_submitted', (select count(*) from public.exam_attempts x join public.exams ex on ex.id = x.exam_id
                               where ex.course_id = pc.id and x.submitted_at >= _from_ts),
           'avg_score', (select round(avg(x.score * 100 / x.max_score), 1) from public.exam_attempts x join public.exams ex on ex.id = x.exam_id
                         where ex.course_id = pc.id and x.status = 'graded' and x.max_score > 0 and x.submitted_at >= _from_ts),
           'to_grade', (select count(*) from public.exam_attempts x join public.exams ex on ex.id = x.exam_id
                        where ex.course_id = pc.id and x.status = 'submitted' and x.needs_manual_grading)
         ) order by pc.students desc, pc.title), '[]'::jsonb)
    into _courses
  from per_course pc;

  with buckets as (
    select (_from + g)::date as start from generate_series(0, _days - 1, _step) g
  ),
  enr as (
    select private.analytics_bucket((e.enrolled_at at time zone 'Africa/Algiers')::date, _from, _step) as start, count(*) as n
    from public.enrollments e join public.courses c on c.id = e.course_id and c.teacher_id = _uid
    where e.enrolled_at >= _from_ts group by 1
  ),
  done as (
    select private.analytics_bucket((lp.completed_at at time zone 'Africa/Algiers')::date, _from, _step) as start, count(*) as n
    from public.lesson_progress lp join public.courses c on c.id = lp.course_id and c.teacher_id = _uid
    where lp.completed_at >= _from_ts group by 1
  )
  select jsonb_agg(jsonb_build_object('start', b.start, 'enrollments', coalesce(e.n, 0), 'lessons', coalesce(d.n, 0)) order by b.start)
    into _series
  from buckets b
  left join enr e on e.start = b.start
  left join done d on d.start = b.start;

  select jsonb_build_object(
    'students', (select count(distinct e.student_id) from public.enrollments e
                 join public.courses c on c.id = e.course_id and c.teacher_id = _uid where e.status = 'active'),
    'new_enrollments', (select count(*) from public.enrollments e join public.courses c on c.id = e.course_id and c.teacher_id = _uid
                        where e.enrolled_at >= _from_ts),
    'new_enrollments_prev', (select count(*) from public.enrollments e join public.courses c on c.id = e.course_id and c.teacher_id = _uid
                             where e.enrolled_at >= _prev_ts and e.enrolled_at < _from_ts),
    'lessons', (select count(*) from public.lesson_progress lp join public.courses c on c.id = lp.course_id and c.teacher_id = _uid
                where lp.completed_at >= _from_ts),
    'lessons_prev', (select count(*) from public.lesson_progress lp join public.courses c on c.id = lp.course_id and c.teacher_id = _uid
                     where lp.completed_at >= _prev_ts and lp.completed_at < _from_ts),
    'exams', (select count(*) from public.exam_attempts x join public.exams ex on ex.id = x.exam_id
              join public.courses c on c.id = ex.course_id and c.teacher_id = _uid where x.submitted_at >= _from_ts),
    'exams_prev', (select count(*) from public.exam_attempts x join public.exams ex on ex.id = x.exam_id
                   join public.courses c on c.id = ex.course_id and c.teacher_id = _uid
                   where x.submitted_at >= _prev_ts and x.submitted_at < _from_ts),
    'avg_score', (select round(avg(x.score * 100 / x.max_score), 1) from public.exam_attempts x join public.exams ex on ex.id = x.exam_id
                  join public.courses c on c.id = ex.course_id and c.teacher_id = _uid
                  where x.status = 'graded' and x.max_score > 0 and x.submitted_at >= _from_ts),
    'to_grade', (select count(*) from public.exam_attempts x join public.exams ex on ex.id = x.exam_id
                 join public.courses c on c.id = ex.course_id and c.teacher_id = _uid
                 where x.status = 'submitted' and x.needs_manual_grading)
  ) into _totals;

  return jsonb_build_object(
    'days', _days,
    'from', _from,
    'to', _today,
    'bucket', case when _step = 7 then 'week' else 'day' end,
    'series', coalesce(_series, '[]'::jsonb),
    'totals', _totals,
    'courses', _courses
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- Per-lesson reach of one course, in course order: how many students opened
-- and finished each published lesson, and average video time.
-- -----------------------------------------------------------------------------
create or replace function public.course_lesson_funnel(_course_id uuid)
returns table (lesson_id uuid, title text, section_title text, lesson_position integer,
               started bigint, completed bigint, avg_watch_minutes numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (public.can_manage_course(_course_id) or public.has_permission('analytics.view')) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return query
  select l.id, l.title, s.title,
         (row_number() over (order by s.sort_order nulls first, l.sort_order, l.created_at))::integer,
         count(lp.student_id),
         count(lp.student_id) filter (where lp.status = 'completed'),
         case when l.has_video then round(avg(lp.watched_seconds) / 60.0, 1) end
  from public.lessons l
  left join public.course_sections s on s.id = l.section_id
  left join public.lesson_progress lp on lp.lesson_id = l.id
  where l.course_id = _course_id and l.status = 'published'
  group by l.id, l.title, l.has_video, l.sort_order, l.created_at, s.title, s.sort_order
  order by 4;
end;
$$;

revoke execute on function private.analytics_bucket(date, date, integer) from public;
revoke execute on function private.analytics_check_range(integer) from public;
revoke execute on function public.platform_analytics(integer) from public, anon;
revoke execute on function public.teacher_analytics(integer) from public, anon;
revoke execute on function public.course_lesson_funnel(uuid) from public, anon;
grant execute on function public.platform_analytics(integer) to authenticated, service_role;
grant execute on function public.teacher_analytics(integer) to authenticated, service_role;
grant execute on function public.course_lesson_funnel(uuid) to authenticated, service_role;

notify pgrst, 'reload schema';
