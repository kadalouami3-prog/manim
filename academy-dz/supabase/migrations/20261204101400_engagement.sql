-- =============================================================================
-- ACADEMY DZ — Migration 15: Engagement (phase 6).
--
--  * Video progress: resume position and watched time are written only through
--    public.save_video_progress, which caps the watched time by the wall-clock
--    time elapsed since the previous report (a student cannot "watch" a one-hour
--    lesson in one request). A lesson with a known duration is completed
--    automatically once 90% of it has been watched.
--  * Achievements and weekly challenges are re-evaluated whenever a student's
--    daily activity changes (lesson, exercise, exam, points), so every source of
--    progress counts, not only lessons and exercises.
--  * Achievement notifications are sent once (the previous version could notify
--    twice when evaluations were nested).
--  * Read APIs for the student dashboard: achievements with progress and the
--    active challenges with progress.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Watched time is no longer writable directly.
-- -----------------------------------------------------------------------------
revoke insert (watched_seconds) on public.lesson_progress from authenticated;
revoke update (watched_seconds) on public.lesson_progress from authenticated;

create or replace function public.save_video_progress(_lesson_id uuid, _position integer, _watched integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := (select auth.uid());
  _lesson record;
  _progress record;
  _exists boolean;
  _allowed integer;
  _add integer;
  _watched_total integer;
  _status public.progress_status;
begin
  if _uid is null then
    raise exception 'denied' using errcode = '42501';
  end if;
  select l.id, l.course_id, l.duration_seconds into _lesson from public.lessons l where l.id = _lesson_id;
  if not found or not public.can_view_lesson_content(_lesson_id) then
    raise exception 'denied' using errcode = '42501';
  end if;

  _position := least(greatest(coalesce(_position, 0), 0), 86400);
  if coalesce(_lesson.duration_seconds, 0) > 0 then
    _position := least(_position, _lesson.duration_seconds);
  end if;

  select * into _progress from public.lesson_progress
  where student_id = _uid and lesson_id = _lesson_id
  for update;
  _exists := found;

  -- Watched time may not grow faster than real time (+5 s for network jitter).
  _allowed := case
    when _exists then ceil(extract(epoch from (now() - _progress.updated_at)))::integer + 5
    else 60
  end;
  _add := least(greatest(coalesce(_watched, 0), 0), _allowed, 600);
  _watched_total := least(coalesce(_progress.watched_seconds, 0) + _add, 864000);

  _status := case
    when _exists and _progress.status = 'completed' then 'completed'
    when coalesce(_lesson.duration_seconds, 0) > 0 and _watched_total >= ceil(_lesson.duration_seconds * 0.9) then 'completed'
    else 'in_progress'
  end::public.progress_status;

  if _exists then
    update public.lesson_progress
      set position_seconds = _position, watched_seconds = _watched_total, status = _status
      where student_id = _uid and lesson_id = _lesson_id;
  else
    insert into public.lesson_progress (student_id, lesson_id, course_id, status, position_seconds, watched_seconds)
    values (_uid, _lesson_id, _lesson.course_id, _status, _position, _watched_total);
  end if;

  return jsonb_build_object(
    'position', _position,
    'watched', _watched_total,
    'completed', _status = 'completed',
    'newly_completed', _status = 'completed' and not (_exists and _progress.status = 'completed')
  );
end;
$$;

revoke execute on function public.save_video_progress(uuid, integer, integer) from public, anon;
grant execute on function public.save_video_progress(uuid, integer, integer) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Achievements
-- -----------------------------------------------------------------------------
create or replace function private.achievement_metric(_user_id uuid, _metric text)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select (case _metric
    when 'lessons_completed' then (select count(*) from public.lesson_progress where student_id = _user_id and status = 'completed')
    when 'exercises_solved'  then (select count(*) from public.exercise_progress where student_id = _user_id and status = 'solved')
    when 'exams_passed'      then (select count(*) from public.points_ledger where user_id = _user_id and reason = 'exam_passed')
    when 'streak_days'       then private.current_streak(_user_id)
    when 'points_total'      then (select coalesce(sum(points), 0) from public.points_ledger where user_id = _user_id)
    else 0
  end)::integer;
$$;

create or replace function private.evaluate_achievements(_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _a record;
  _inserted integer;
begin
  for _a in
    select * from public.achievements a
    where a.is_active
      and not exists (select 1 from public.user_achievements ua where ua.user_id = _user_id and ua.achievement_id = a.id)
    order by a.sort_order
  loop
    if private.achievement_metric(_user_id, _a.metric) >= _a.threshold then
      -- Record first, then reward: a nested evaluation sees it as earned.
      insert into public.user_achievements (user_id, achievement_id) values (_user_id, _a.id) on conflict do nothing;
      get diagnostics _inserted = row_count;
      if _inserted > 0 then
        insert into public.notifications (user_id, kind, title, body, link, data)
        values (_user_id, 'achievement', _a.name_ar, _a.description_ar, '/dashboard/student/achievements',
                jsonb_build_object('achievement_id', _a.id, 'code', _a.code));
        if _a.reward_points > 0 then
          perform private.award_points(_user_id, _a.reward_points, 'achievement', _a.id);
        end if;
      end if;
    end if;
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- Weekly challenges
-- -----------------------------------------------------------------------------
-- Progress over the challenge window, counted in whole days (Algeria time).
create or replace function private.challenge_progress(_user_id uuid, _metric text, _starts_at timestamptz, _ends_at timestamptz)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(case _metric
      when 'lessons_completed'   then d.lessons_completed
      when 'exercises_attempted' then d.exercises_attempted
      when 'exams_submitted'     then d.exams_submitted
      when 'points_earned'       then d.points_earned
      else 0
    end), 0)::integer
  from public.daily_activity d
  where d.user_id = _user_id
    and d.activity_date between (_starts_at at time zone 'Africa/Algiers')::date
                            and (_ends_at at time zone 'Africa/Algiers')::date;
$$;

-- Active challenges that apply to a student (all levels, or the student's level).
create or replace function private.challenges_for(_user_id uuid)
returns setof public.challenges
language sql
stable
security definer
set search_path = ''
as $$
  select c.*
  from public.challenges c
  join public.student_profiles sp on sp.user_id = _user_id
  where c.is_active
    and now() >= c.starts_at and now() < c.ends_at
    and (c.level_id is null or c.level_id = sp.level_id);
$$;

create or replace function private.evaluate_challenges(_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _c record;
  _inserted integer;
begin
  for _c in
    select c.* from private.challenges_for(_user_id) c
    where not exists (select 1 from public.challenge_completions cc where cc.challenge_id = c.id and cc.user_id = _user_id)
  loop
    if private.challenge_progress(_user_id, _c.metric, _c.starts_at, _c.ends_at) >= _c.target then
      insert into public.challenge_completions (challenge_id, user_id) values (_c.id, _user_id) on conflict do nothing;
      get diagnostics _inserted = row_count;
      if _inserted > 0 then
        insert into public.notifications (user_id, kind, title, body, link, data)
        values (_user_id, 'challenge', _c.title, _c.description, '/dashboard/student/achievements',
                jsonb_build_object('challenge_id', _c.id, 'points', _c.reward_points));
        if _c.reward_points > 0 then
          perform private.award_points(_user_id, _c.reward_points, 'challenge_completed', _c.id);
        end if;
      end if;
    end if;
  end loop;
end;
$$;

-- Every change of daily activity (lessons, exercises, exams, points) re-evaluates.
-- Recursion is bounded: each award is recorded before its points are added.
create or replace function private.after_daily_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.evaluate_achievements(new.user_id);
  perform private.evaluate_challenges(new.user_id);
  return null;
end;
$$;
create trigger daily_activity_rewards after insert or update on public.daily_activity
  for each row execute function private.after_daily_activity();

-- -----------------------------------------------------------------------------
-- Read APIs
-- -----------------------------------------------------------------------------
create or replace function public.get_my_achievements()
returns table (
  id uuid, code text, name_ar text, name_fr text, name_en text,
  description_ar text, description_fr text, description_en text,
  icon text, metric text, threshold integer, reward_points integer,
  progress integer, earned_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  with m as (
    select metric, private.achievement_metric((select auth.uid()), metric) as value
    from (values ('lessons_completed'), ('exercises_solved'), ('exams_passed'), ('streak_days'), ('points_total')) v (metric)
  )
  select a.id, a.code, a.name_ar, a.name_fr, a.name_en,
         a.description_ar, a.description_fr, a.description_en,
         a.icon, a.metric, a.threshold, a.reward_points,
         case when ua.earned_at is not null then a.threshold else least(coalesce(m.value, 0), a.threshold) end,
         ua.earned_at
  from public.achievements a
  left join m on m.metric = a.metric
  left join public.user_achievements ua on ua.achievement_id = a.id and ua.user_id = (select auth.uid())
  where (select auth.uid()) is not null
    and (a.is_active or ua.earned_at is not null)
  order by a.sort_order, a.threshold;
$$;

create or replace function public.get_my_challenges()
returns table (
  id uuid, title text, description text, metric text, target integer, reward_points integer,
  starts_at timestamptz, ends_at timestamptz, progress integer, completed boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.title, c.description, c.metric, c.target, c.reward_points, c.starts_at, c.ends_at,
         least(private.challenge_progress((select auth.uid()), c.metric, c.starts_at, c.ends_at), c.target),
         exists (select 1 from public.challenge_completions cc where cc.challenge_id = c.id and cc.user_id = (select auth.uid()))
  from private.challenges_for((select auth.uid())) c
  order by 10, c.ends_at;
$$;

revoke execute on function public.get_my_achievements() from public, anon;
revoke execute on function public.get_my_challenges() from public, anon;
grant execute on function public.get_my_achievements() to authenticated, service_role;
grant execute on function public.get_my_challenges() to authenticated, service_role;
