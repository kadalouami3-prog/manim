-- =============================================================================
-- ACADEMY DZ — Migration 07: Learning progress, activity, points, achievements,
-- weekly challenges and privacy-aware leaderboards.
-- Points and activity are written only by database triggers/functions.
-- =============================================================================

create table public.lesson_progress (
  student_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  lesson_id uuid not null,
  course_id uuid not null,
  status public.progress_status not null default 'in_progress',
  position_seconds integer not null default 0 check (position_seconds between 0 and 86400),
  watched_seconds integer not null default 0 check (watched_seconds between 0 and 864000),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (student_id, lesson_id),
  foreign key (lesson_id, course_id) references public.lessons (id, course_id) on delete cascade
);
create index lesson_progress_course_idx on public.lesson_progress (student_id, course_id);
create index lesson_progress_lesson_idx on public.lesson_progress (lesson_id);
create trigger lesson_progress_set_updated_at before update on public.lesson_progress
  for each row execute function public.set_updated_at();

-- One row per user per day (Algeria time), feeding streaks and weekly charts.
create table public.daily_activity (
  user_id uuid not null references public.profiles (id) on delete cascade,
  activity_date date not null,
  lessons_completed integer not null default 0,
  exercises_attempted integer not null default 0,
  exams_submitted integer not null default 0,
  points_earned integer not null default 0,
  primary key (user_id, activity_date)
);
create index daily_activity_date_idx on public.daily_activity (activity_date);

create table public.points_ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  points integer not null check (points between -10000 and 10000),
  reason text not null check (reason in (
    'lesson_completed', 'exercise_solved', 'exam_submitted', 'exam_passed',
    'achievement', 'challenge_completed', 'adjustment'
  )),
  source_id uuid,
  created_at timestamptz not null default now()
);
create unique index points_ledger_once on public.points_ledger (user_id, reason, source_id) where source_id is not null;
create index points_ledger_user_idx on public.points_ledger (user_id, created_at desc);
create index points_ledger_created_idx on public.points_ledger (created_at);

create table public.achievements (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9_]{2,40}$'),
  name_ar text not null check (char_length(name_ar) between 2 and 120),
  name_fr text check (char_length(name_fr) <= 120),
  name_en text check (char_length(name_en) <= 120),
  description_ar text check (char_length(description_ar) <= 500),
  description_fr text check (char_length(description_fr) <= 500),
  description_en text check (char_length(description_en) <= 500),
  icon text not null default 'award' check (icon ~ '^[a-z0-9-]{1,40}$'),
  metric text not null check (metric in ('lessons_completed', 'exercises_solved', 'exams_passed', 'streak_days', 'points_total')),
  threshold integer not null check (threshold > 0),
  reward_points integer not null default 0 check (reward_points between 0 and 10000),
  is_active boolean not null default true,
  sort_order smallint not null default 0,
  created_at timestamptz not null default now()
);

create table public.user_achievements (
  user_id uuid not null references public.profiles (id) on delete cascade,
  achievement_id uuid not null references public.achievements (id) on delete cascade,
  earned_at timestamptz not null default now(),
  primary key (user_id, achievement_id)
);

create table public.challenges (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 200),
  description text check (char_length(description) <= 2000),
  level_id uuid references public.levels (id) on delete set null,
  metric text not null check (metric in ('lessons_completed', 'exercises_attempted', 'exams_submitted', 'points_earned')),
  target integer not null check (target > 0),
  reward_points integer not null default 0 check (reward_points between 0 and 10000),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  is_active boolean not null default true,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index challenges_active_idx on public.challenges (is_active, starts_at, ends_at);

create table public.challenge_completions (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  completed_at timestamptz not null default now(),
  primary key (challenge_id, user_id)
);

-- Starter achievements (thresholds editable by administrators).
insert into public.achievements (code, name_ar, name_fr, name_en, description_ar, icon, metric, threshold, reward_points, sort_order) values
  ('first_lesson',  'الخطوة الأولى',  'Premier pas',       'First step',      'أكملت أول درس',              'footprints', 'lessons_completed', 1,   10, 1),
  ('lessons_10',    'متعلم مثابر',    'Apprenant assidu',  'Dedicated learner','أكملت 10 دروس',              'book-open',  'lessons_completed', 10,  50, 2),
  ('lessons_50',    'قارئ نهم',       'Grand lecteur',     'Avid learner',    'أكملت 50 درسًا',             'library',    'lessons_completed', 50, 200, 3),
  ('exercises_10',  'حلّال المسائل',  'Résolveur',         'Problem solver',  'حللت 10 تمارين',             'pencil',     'exercises_solved',  10,  50, 4),
  ('exam_passed_1', 'أول نجاح',       'Première réussite', 'First pass',      'نجحت في أول اختبار',         'trophy',     'exams_passed',      1,   30, 5),
  ('streak_7',      'أسبوع متواصل',   'Semaine continue',  '7-day streak',    'تعلمت 7 أيام متتالية',        'flame',      'streak_days',       7,   70, 6),
  ('streak_30',     'شهر من المثابرة','Mois de constance', '30-day streak',   'تعلمت 30 يومًا متتاليًا',     'flame',      'streak_days',       30, 300, 7);

-- -----------------------------------------------------------------------------
-- Internal helpers
-- -----------------------------------------------------------------------------
create or replace function private.local_today()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Africa/Algiers')::date;
$$;

create or replace function private.bump_activity(_user_id uuid, _metric text, _amount integer default 1)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.daily_activity (user_id, activity_date, lessons_completed, exercises_attempted, exams_submitted, points_earned)
  values (
    _user_id, private.local_today(),
    case when _metric = 'lessons_completed' then _amount else 0 end,
    case when _metric = 'exercises_attempted' then _amount else 0 end,
    case when _metric = 'exams_submitted' then _amount else 0 end,
    case when _metric = 'points_earned' then _amount else 0 end
  )
  on conflict (user_id, activity_date) do update set
    lessons_completed   = public.daily_activity.lessons_completed   + excluded.lessons_completed,
    exercises_attempted = public.daily_activity.exercises_attempted + excluded.exercises_attempted,
    exams_submitted     = public.daily_activity.exams_submitted     + excluded.exams_submitted,
    points_earned       = public.daily_activity.points_earned       + excluded.points_earned;
end;
$$;

-- Awards points once per (user, reason, source). Returns true if awarded.
create or replace function private.award_points(_user_id uuid, _points integer, _reason text, _source_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  _inserted integer;
begin
  insert into public.points_ledger (user_id, points, reason, source_id)
  values (_user_id, _points, _reason, _source_id)
  on conflict (user_id, reason, source_id) where source_id is not null do nothing;
  get diagnostics _inserted = row_count;
  if _inserted > 0 and _points <> 0 then
    perform private.bump_activity(_user_id, 'points_earned', _points);
  end if;
  return _inserted > 0;
end;
$$;

create or replace function private.current_streak(_user_id uuid)
returns integer
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _day date := private.local_today();
  _streak integer := 0;
begin
  -- A streak survives until the end of the day after the last activity.
  if not exists (select 1 from public.daily_activity where user_id = _user_id and activity_date = _day) then
    _day := _day - 1;
  end if;
  while exists (select 1 from public.daily_activity where user_id = _user_id and activity_date = _day) loop
    _streak := _streak + 1;
    _day := _day - 1;
  end loop;
  return _streak;
end;
$$;

create or replace function private.evaluate_achievements(_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _a record;
  _value integer;
begin
  for _a in
    select * from public.achievements a
    where a.is_active
      and not exists (select 1 from public.user_achievements ua where ua.user_id = _user_id and ua.achievement_id = a.id)
  loop
    _value := case _a.metric
      when 'lessons_completed' then (select count(*) from public.lesson_progress where student_id = _user_id and status = 'completed')
      when 'exercises_solved'  then (select count(*) from public.exercise_progress where student_id = _user_id and status = 'solved')
      when 'exams_passed'      then (select count(*) from public.points_ledger where user_id = _user_id and reason = 'exam_passed')
      when 'streak_days'       then private.current_streak(_user_id)
      when 'points_total'      then (select coalesce(sum(points), 0) from public.points_ledger where user_id = _user_id)
    end;
    if _value >= _a.threshold then
      insert into public.user_achievements (user_id, achievement_id) values (_user_id, _a.id) on conflict do nothing;
      if _a.reward_points > 0 then
        perform private.award_points(_user_id, _a.reward_points, 'achievement', _a.id);
      end if;
      insert into public.notifications (user_id, kind, title, body, link)
      values (_user_id, 'achievement', _a.name_ar, _a.description_ar, '/dashboard/student/achievements');
    end if;
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- Triggers
-- -----------------------------------------------------------------------------
create or replace function private.on_lesson_progress_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'completed' then
    new.completed_at := coalesce(new.completed_at, now());
  else
    new.completed_at := null;
  end if;
  return new;
end;
$$;
create trigger lesson_progress_stamp before insert or update on public.lesson_progress
  for each row execute function private.on_lesson_progress_change();

create or replace function private.after_lesson_completed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _newly_completed boolean := new.status = 'completed';
begin
  if tg_op = 'UPDATE' then
    _newly_completed := _newly_completed and old.completed_at is null;
  end if;
  if _newly_completed then
    if private.award_points(new.student_id, 10, 'lesson_completed', new.lesson_id) then
      perform private.bump_activity(new.student_id, 'lessons_completed', 1);
    end if;
    perform private.evaluate_achievements(new.student_id);
  end if;
  return null;
end;
$$;
create trigger lesson_progress_rewards after insert or update on public.lesson_progress
  for each row execute function private.after_lesson_completed();

create or replace function private.after_exercise_progress()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    perform private.bump_activity(new.student_id, 'exercises_attempted', 1);
  end if;
  if new.status = 'solved' then
    perform private.award_points(new.student_id, 5, 'exercise_solved', new.exercise_id);
    perform private.evaluate_achievements(new.student_id);
  end if;
  return null;
end;
$$;
create trigger exercise_progress_rewards after insert or update on public.exercise_progress
  for each row execute function private.after_exercise_progress();

-- -----------------------------------------------------------------------------
-- Read APIs
-- -----------------------------------------------------------------------------
create or replace function public.get_my_stats()
returns table (total_points bigint, current_streak integer, lessons_completed bigint, exercises_solved bigint, achievements_earned bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select coalesce(sum(points), 0) from public.points_ledger where user_id = (select auth.uid())),
    private.current_streak((select auth.uid())),
    (select count(*) from public.lesson_progress where student_id = (select auth.uid()) and status = 'completed'),
    (select count(*) from public.exercise_progress where student_id = (select auth.uid()) and status = 'solved'),
    (select count(*) from public.user_achievements where user_id = (select auth.uid()));
$$;

-- Leaderboard honouring each student's privacy choice:
-- public → name shown, anonymous → pseudonym, hidden → excluded.
create or replace function public.get_leaderboard(_period text default 'week', _level_id uuid default null, _limit integer default 20)
returns table (rank bigint, display_name text, points bigint, is_me boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with scoped as (
    select pl.user_id, sum(pl.points)::bigint as points
    from public.points_ledger pl
    join public.student_profiles sp on sp.user_id = pl.user_id
    join public.profiles p on p.id = pl.user_id and p.status = 'active'
    where sp.leaderboard_visibility <> 'hidden'
      and (_level_id is null or sp.level_id = _level_id)
      and pl.created_at >= case _period
        when 'week' then date_trunc('week', now() at time zone 'Africa/Algiers') at time zone 'Africa/Algiers'
        when 'month' then date_trunc('month', now() at time zone 'Africa/Algiers') at time zone 'Africa/Algiers'
        else '-infinity'::timestamptz
      end
    group by pl.user_id
    having sum(pl.points) > 0
  )
  select
    rank() over (order by s.points desc) as rank,
    case
      when s.user_id = (select auth.uid()) then coalesce(nullif(p.full_name, ''), '—')
      when sp.leaderboard_visibility = 'public' then coalesce(nullif(p.full_name, ''), '—')
      else 'طالب #' || upper(substr(md5(s.user_id::text), 1, 4))
    end as display_name,
    s.points,
    s.user_id = (select auth.uid()) as is_me
  from scoped s
  join public.profiles p on p.id = s.user_id
  join public.student_profiles sp on sp.user_id = s.user_id
  order by s.points desc
  limit least(greatest(_limit, 1), 100);
$$;

revoke execute on function public.get_my_stats() from public, anon;
revoke execute on function public.get_leaderboard(text, uuid, integer) from public, anon;
grant execute on function public.get_my_stats() to authenticated, service_role;
grant execute on function public.get_leaderboard(text, uuid, integer) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Row Level Security & privileges
-- -----------------------------------------------------------------------------
alter table public.lesson_progress enable row level security;
alter table public.daily_activity enable row level security;
alter table public.points_ledger enable row level security;
alter table public.achievements enable row level security;
alter table public.user_achievements enable row level security;
alter table public.challenges enable row level security;
alter table public.challenge_completions enable row level security;

revoke all on public.lesson_progress, public.daily_activity, public.points_ledger, public.achievements,
  public.user_achievements, public.challenges, public.challenge_completions from anon, authenticated;

grant select on public.lesson_progress to authenticated;
grant insert (lesson_id, course_id, status, position_seconds, watched_seconds) on public.lesson_progress to authenticated;
grant update (status, position_seconds, watched_seconds) on public.lesson_progress to authenticated;
create policy lesson_progress_select on public.lesson_progress for select to authenticated
  using (
    student_id = (select auth.uid())
    or public.can_manage_course(course_id)
    or public.has_permission('analytics.view')
  );
create policy lesson_progress_insert on public.lesson_progress for insert to authenticated
  with check (student_id = (select auth.uid()) and public.can_view_lesson_content(lesson_id));
create policy lesson_progress_update on public.lesson_progress for update to authenticated
  using (student_id = (select auth.uid()))
  with check (student_id = (select auth.uid()) and public.can_view_lesson_content(lesson_id));

grant select on public.daily_activity, public.points_ledger, public.user_achievements, public.challenge_completions to authenticated;
create policy daily_activity_select on public.daily_activity for select to authenticated
  using (user_id = (select auth.uid()) or public.is_teacher_of_student(user_id) or public.has_permission('analytics.view'));
create policy points_ledger_select on public.points_ledger for select to authenticated
  using (user_id = (select auth.uid()) or public.has_permission('analytics.view'));
create policy user_achievements_select on public.user_achievements for select to authenticated
  using (user_id = (select auth.uid()) or public.has_permission('analytics.view'));
create policy challenge_completions_select on public.challenge_completions for select to authenticated
  using (user_id = (select auth.uid()) or public.has_permission('analytics.view'));

grant select on public.achievements, public.challenges to anon, authenticated;
grant insert, update, delete on public.achievements, public.challenges to authenticated;
create policy achievements_read on public.achievements for select to anon, authenticated
  using (is_active or public.has_permission('settings.manage'));
create policy achievements_write on public.achievements for all to authenticated
  using (public.has_permission('settings.manage')) with check (public.has_permission('settings.manage'));
create policy challenges_read on public.challenges for select to anon, authenticated
  using (is_active or public.has_permission('content.moderate') or public.has_permission('settings.manage'));
create policy challenges_write on public.challenges for all to authenticated
  using (public.has_permission('settings.manage') or public.has_permission('courses.manage_all'))
  with check (public.has_permission('settings.manage') or public.has_permission('courses.manage_all'));
