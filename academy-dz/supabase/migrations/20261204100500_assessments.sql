-- =============================================================================
-- ACADEMY DZ — Migration 06: Question bank, exercises and examinations
--
-- Security model:
--  * Students never read the question bank, choices or answer keys directly.
--    During an attempt they receive questions through server code that strips
--    keys; answers are graded on the server.
--  * Students may write their own answers only while their attempt is open.
--  * Grades/corrections become visible only when the exam's review rule allows.
-- =============================================================================

create table public.questions (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references public.profiles (id) on delete restrict,
  subject_id uuid not null references public.subjects (id) on delete restrict,
  level_id uuid references public.levels (id) on delete set null,
  chapter_id uuid references public.chapters (id) on delete set null,
  type public.question_type not null,
  prompt text not null check (char_length(prompt) between 1 and 20000),
  image_path text check (char_length(image_path) <= 500),
  default_points numeric(6, 2) not null default 1 check (default_points > 0 and default_points <= 1000),
  difficulty public.difficulty_level not null default 'medium',
  is_shared boolean not null default false,
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index questions_author_idx on public.questions (author_id);
create index questions_bank_idx on public.questions (subject_id, level_id, chapter_id);
create trigger questions_set_updated_at before update on public.questions for each row execute function public.set_updated_at();

create table public.question_choices (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions (id) on delete cascade,
  label text not null check (char_length(label) between 1 and 2000),
  image_path text check (char_length(image_path) <= 500),
  sort_order smallint not null default 0
);
create index question_choices_question_idx on public.question_choices (question_id, sort_order);

-- Answer keys and detailed corrections (never readable by students).
create table public.question_answer_keys (
  question_id uuid primary key references public.questions (id) on delete cascade,
  correct_choice_ids uuid[] not null default '{}',
  correct_boolean boolean,
  accepted_answers text[] not null default '{}' check (cardinality(accepted_answers) <= 50),
  case_sensitive boolean not null default false,
  numeric_answer numeric,
  numeric_tolerance numeric not null default 0 check (numeric_tolerance >= 0),
  tolerance_is_relative boolean not null default false,
  unit text check (char_length(unit) <= 40),
  expression_answer text check (char_length(expression_answer) <= 500),
  expression_variables text[] not null default '{x}' check (cardinality(expression_variables) <= 5),
  explanation text check (char_length(explanation) <= 50000),
  updated_at timestamptz not null default now()
);
create trigger question_answer_keys_set_updated_at before update on public.question_answer_keys for each row execute function public.set_updated_at();

-- Every correct_choice_id must be a choice of the same question.
create or replace function private.validate_answer_key()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from unnest(new.correct_choice_ids) as cid
    where not exists (select 1 from public.question_choices qc where qc.id = cid and qc.question_id = new.question_id)
  ) then
    raise exception 'Answer key references a choice of another question' using errcode = '23503';
  end if;
  return new;
end;
$$;
create trigger question_answer_keys_validate before insert or update on public.question_answer_keys
  for each row execute function private.validate_answer_key();

-- -----------------------------------------------------------------------------
-- Exercises (problem statement + step-by-step solution)
-- -----------------------------------------------------------------------------
create table public.exercises (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references public.profiles (id) on delete restrict,
  course_id uuid references public.courses (id) on delete cascade,
  lesson_id uuid references public.lessons (id) on delete set null,
  chapter_id uuid references public.chapters (id) on delete set null,
  subject_id uuid not null references public.subjects (id) on delete restrict,
  level_id uuid not null references public.levels (id) on delete restrict,
  title text not null check (char_length(title) between 2 and 200),
  statement text not null check (char_length(statement) between 1 and 50000),
  difficulty public.difficulty_level not null default 'medium',
  access_type public.course_access not null default 'free',
  solution_visibility public.solution_visibility not null default 'after_attempt',
  solution_released_at timestamptz,
  status public.content_status not null default 'draft',
  published_at timestamptz,
  sort_order smallint not null default 0,
  tags text[] not null default '{}' check (cardinality(tags) <= 20),
  search_vector tsvector generated always as (
    public.build_search_vector(title, public.text_array_to_string(tags), statement)
  ) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index exercises_browse_idx on public.exercises (status, level_id, subject_id, chapter_id);
create index exercises_course_idx on public.exercises (course_id, sort_order);
create index exercises_search_idx on public.exercises using gin (search_vector);
create trigger exercises_set_updated_at before update on public.exercises for each row execute function public.set_updated_at();
create trigger exercises_stamp_publication before insert or update on public.exercises
  for each row execute function private.stamp_lesson_publication();

create table public.exercise_solutions (
  exercise_id uuid primary key references public.exercises (id) on delete cascade,
  solution text not null check (char_length(solution) between 1 and 100000),
  hints text check (char_length(hints) <= 10000),
  updated_at timestamptz not null default now()
);
create trigger exercise_solutions_set_updated_at before update on public.exercise_solutions for each row execute function public.set_updated_at();

create table public.exercise_progress (
  student_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  exercise_id uuid not null references public.exercises (id) on delete cascade,
  status public.exercise_progress_status not null default 'attempted',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (student_id, exercise_id)
);
create index exercise_progress_exercise_idx on public.exercise_progress (exercise_id);
create trigger exercise_progress_set_updated_at before update on public.exercise_progress for each row execute function public.set_updated_at();

-- -----------------------------------------------------------------------------
-- Examinations
-- -----------------------------------------------------------------------------
create table public.exams (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null default auth.uid() references public.profiles (id) on delete restrict,
  course_id uuid references public.courses (id) on delete cascade,
  subject_id uuid not null references public.subjects (id) on delete restrict,
  level_id uuid not null references public.levels (id) on delete restrict,
  chapter_id uuid references public.chapters (id) on delete set null,
  title text not null check (char_length(title) between 2 and 200),
  description text check (char_length(description) <= 10000),
  kind public.exam_kind not null default 'quiz',
  access_type public.course_access not null default 'free',
  duration_minutes smallint check (duration_minutes between 1 and 600),
  opens_at timestamptz,
  closes_at timestamptz,
  max_attempts smallint check (max_attempts between 1 and 100),
  shuffle_questions boolean not null default false,
  shuffle_choices boolean not null default false,
  review_mode public.review_mode not null default 'immediate',
  results_published_at timestamptz,
  passing_score numeric(5, 2) check (passing_score between 0 and 100),
  total_points numeric(8, 2) not null default 0,
  status public.content_status not null default 'draft',
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (closes_at is null or opens_at is null or closes_at > opens_at)
);
create index exams_course_idx on public.exams (course_id);
create index exams_browse_idx on public.exams (status, level_id, subject_id);
create index exams_author_idx on public.exams (author_id);
create trigger exams_set_updated_at before update on public.exams for each row execute function public.set_updated_at();
create trigger exams_stamp_publication before insert or update on public.exams
  for each row execute function private.stamp_lesson_publication();

create table public.exam_sections (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  description text check (char_length(description) <= 5000),
  sort_order smallint not null default 0,
  unique (id, exam_id)
);
create index exam_sections_exam_idx on public.exam_sections (exam_id, sort_order);

create table public.exam_questions (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams (id) on delete cascade,
  section_id uuid,
  question_id uuid not null references public.questions (id) on delete restrict,
  points numeric(6, 2) not null check (points > 0 and points <= 1000),
  sort_order smallint not null default 0,
  unique (exam_id, question_id),
  unique (id, exam_id),
  foreign key (section_id, exam_id) references public.exam_sections (id, exam_id) on delete set null (section_id)
);
create index exam_questions_exam_idx on public.exam_questions (exam_id, sort_order);
create index exam_questions_question_idx on public.exam_questions (question_id);

create or replace function private.refresh_exam_total_points()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _exam uuid := coalesce(new.exam_id, old.exam_id);
begin
  update public.exams
     set total_points = coalesce((select sum(points) from public.exam_questions where exam_id = _exam), 0)
   where id = _exam;
  return null;
end;
$$;
create trigger exam_questions_total_points after insert or update or delete on public.exam_questions
  for each row execute function private.refresh_exam_total_points();

create table public.exam_attempts (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  attempt_number smallint not null check (attempt_number >= 1),
  status public.attempt_status not null default 'in_progress',
  started_at timestamptz not null default now(),
  deadline_at timestamptz,
  submitted_at timestamptz,
  graded_at timestamptz,
  score numeric(8, 2),
  max_score numeric(8, 2),
  needs_manual_grading boolean not null default false,
  question_order uuid[] not null default '{}',
  choice_seed integer not null default floor(random() * 2147483647)::integer,
  unique (exam_id, student_id, attempt_number),
  unique (id, exam_id)
);
create index exam_attempts_student_idx on public.exam_attempts (student_id, exam_id);
create index exam_attempts_exam_status_idx on public.exam_attempts (exam_id, status);
create unique index exam_attempts_one_open on public.exam_attempts (exam_id, student_id) where status = 'in_progress';

create table public.attempt_answers (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null,
  exam_id uuid not null,
  exam_question_id uuid not null,
  response jsonb not null default '{}'::jsonb check (pg_column_size(response) <= 20000),
  answered_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (attempt_id, exam_question_id),
  foreign key (attempt_id, exam_id) references public.exam_attempts (id, exam_id) on delete cascade,
  foreign key (exam_question_id, exam_id) references public.exam_questions (id, exam_id) on delete cascade
);
create index attempt_answers_question_idx on public.attempt_answers (exam_question_id);
create trigger attempt_answers_set_updated_at before update on public.attempt_answers for each row execute function public.set_updated_at();

create table public.answer_grades (
  attempt_answer_id uuid primary key references public.attempt_answers (id) on delete cascade,
  is_correct boolean,
  points_awarded numeric(6, 2) not null default 0 check (points_awarded >= 0),
  auto_graded boolean not null default true,
  feedback text check (char_length(feedback) <= 5000),
  graded_by uuid references public.profiles (id) on delete set null,
  graded_at timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- Access functions
-- -----------------------------------------------------------------------------
create or replace function public.can_manage_exam(_exam_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.exams e
    where e.id = _exam_id
      and (
        (e.author_id = (select auth.uid()) and public.has_role('teacher'))
        or public.has_permission('exams.manage_all')
        or (e.course_id is not null and public.can_manage_course(e.course_id))
      )
  );
$$;

create or replace function public.can_take_exam(_exam_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.exams e
    where e.id = _exam_id
      and e.status = 'published'
      and case
        when e.course_id is not null then public.can_access_course(e.course_id)
        else e.access_type = 'free' or public.has_active_subscription(e.level_id)
      end
  );
$$;

create or replace function public.can_view_exercise(_exercise_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.exercises x
    where x.id = _exercise_id
      and (
        (x.author_id = (select auth.uid()) and public.has_role('teacher'))
        or public.has_permission('exams.manage_all')
        or (x.course_id is not null and public.can_manage_course(x.course_id))
        or (
          x.status = 'published'
          and case
            when x.course_id is not null then public.can_access_course(x.course_id)
            else x.access_type = 'free' or public.has_active_subscription(x.level_id)
          end
        )
      )
  );
$$;

create or replace function public.can_view_exercise_solution(_exercise_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.exercises x
    where x.id = _exercise_id
      and public.can_view_exercise(x.id)
      and (
        (x.author_id = (select auth.uid()))
        or public.has_permission('exams.manage_all')
        or (x.course_id is not null and public.can_manage_course(x.course_id))
        or x.solution_visibility = 'always'
        or (x.solution_visibility = 'on_release' and x.solution_released_at is not null and x.solution_released_at <= now())
        or (x.solution_visibility = 'after_attempt' and exists (
              select 1 from public.exercise_progress ep
              where ep.exercise_id = x.id and ep.student_id = (select auth.uid())))
      )
  );
$$;

-- Attempt is owned by the caller, in progress and inside its deadline
-- (30 s grace for network latency on the final autosave).
create or replace function public.attempt_is_open(_attempt_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.exam_attempts a
    join public.exams e on e.id = a.exam_id
    where a.id = _attempt_id
      and a.student_id = (select auth.uid())
      and a.status = 'in_progress'
      and (a.deadline_at is null or now() <= a.deadline_at + interval '30 seconds')
      and (e.closes_at is null or now() <= e.closes_at + interval '30 seconds')
  );
$$;

-- Whether the student may see per-question grades and corrections.
create or replace function public.attempt_review_released(_attempt_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.exam_attempts a
    join public.exams e on e.id = a.exam_id
    where a.id = _attempt_id
      and a.status in ('submitted', 'graded')
      and case e.review_mode
        when 'immediate' then true
        when 'after_close' then e.closes_at is not null and now() > e.closes_at
        when 'manual' then e.results_published_at is not null and e.results_published_at <= now()
      end
  );
$$;

revoke execute on function public.can_manage_exam(uuid) from public;
revoke execute on function public.can_take_exam(uuid) from public;
revoke execute on function public.can_view_exercise(uuid) from public;
revoke execute on function public.can_view_exercise_solution(uuid) from public;
revoke execute on function public.attempt_is_open(uuid) from public;
revoke execute on function public.attempt_review_released(uuid) from public;
grant execute on function public.can_manage_exam(uuid) to authenticated, service_role;
grant execute on function public.can_take_exam(uuid) to anon, authenticated, service_role;
grant execute on function public.can_view_exercise(uuid) to anon, authenticated, service_role;
grant execute on function public.can_view_exercise_solution(uuid) to anon, authenticated, service_role;
grant execute on function public.attempt_is_open(uuid) to authenticated, service_role;
grant execute on function public.attempt_review_released(uuid) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Row Level Security & privileges
-- -----------------------------------------------------------------------------
alter table public.questions enable row level security;
alter table public.question_choices enable row level security;
alter table public.question_answer_keys enable row level security;
alter table public.exercises enable row level security;
alter table public.exercise_solutions enable row level security;
alter table public.exercise_progress enable row level security;
alter table public.exams enable row level security;
alter table public.exam_sections enable row level security;
alter table public.exam_questions enable row level security;
alter table public.exam_attempts enable row level security;
alter table public.attempt_answers enable row level security;
alter table public.answer_grades enable row level security;

revoke all on public.questions, public.question_choices, public.question_answer_keys,
  public.exercises, public.exercise_solutions, public.exercise_progress, public.exams,
  public.exam_sections, public.exam_questions, public.exam_attempts, public.attempt_answers,
  public.answer_grades from anon, authenticated;

-- Question bank: authors, shared questions for teachers, and exam managers.
grant select, insert, update, delete on public.questions, public.question_choices, public.question_answer_keys to authenticated;
create policy questions_select on public.questions for select to authenticated
  using (
    author_id = (select auth.uid())
    or (is_shared and public.has_role('teacher'))
    or public.has_permission('exams.manage_all')
  );
create policy questions_insert on public.questions for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and (public.has_permission('courses.create') or public.has_permission('exams.manage_all'))
  );
create policy questions_update on public.questions for update to authenticated
  using (author_id = (select auth.uid()) or public.has_permission('exams.manage_all'))
  with check (author_id = (select auth.uid()) or public.has_permission('exams.manage_all'));
create policy questions_delete on public.questions for delete to authenticated
  using (author_id = (select auth.uid()) or public.has_permission('exams.manage_all'));

create policy question_choices_select on public.question_choices for select to authenticated
  using (exists (select 1 from public.questions q where q.id = question_id));
create policy question_choices_write on public.question_choices for all to authenticated
  using (exists (select 1 from public.questions q where q.id = question_id
                 and (q.author_id = (select auth.uid()) or public.has_permission('exams.manage_all'))))
  with check (exists (select 1 from public.questions q where q.id = question_id
                 and (q.author_id = (select auth.uid()) or public.has_permission('exams.manage_all'))));

create policy question_answer_keys_select on public.question_answer_keys for select to authenticated
  using (exists (select 1 from public.questions q where q.id = question_id));
create policy question_answer_keys_write on public.question_answer_keys for all to authenticated
  using (exists (select 1 from public.questions q where q.id = question_id
                 and (q.author_id = (select auth.uid()) or public.has_permission('exams.manage_all'))))
  with check (exists (select 1 from public.questions q where q.id = question_id
                 and (q.author_id = (select auth.uid()) or public.has_permission('exams.manage_all'))));

-- Exercises
grant select on public.exercises to anon, authenticated;
grant insert, update, delete on public.exercises to authenticated;
-- Evaluated on the row's own columns (not by id) so INSERT … RETURNING works.
create policy exercises_select on public.exercises for select to anon, authenticated
  using (
    (author_id = (select auth.uid()) and public.has_role('teacher'))
    or public.has_permission('exams.manage_all')
    or (course_id is not null and public.can_manage_course(course_id))
    or (
      status = 'published'
      and case
        when course_id is not null then public.can_access_course(course_id)
        else access_type = 'free' or public.has_active_subscription(level_id)
      end
    )
  );
create policy exercises_insert on public.exercises for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and (
      public.has_permission('exams.manage_all')
      or (public.has_permission('courses.create') and (course_id is null or public.can_manage_course(course_id)))
    )
  );
create policy exercises_update on public.exercises for update to authenticated
  using ((author_id = (select auth.uid()) and public.has_role('teacher')) or public.has_permission('exams.manage_all'))
  with check (
    ((author_id = (select auth.uid()) and public.has_role('teacher')) or public.has_permission('exams.manage_all'))
    and (course_id is null or public.can_manage_course(course_id))
  );
create policy exercises_delete on public.exercises for delete to authenticated
  using ((author_id = (select auth.uid()) and public.has_role('teacher')) or public.has_permission('exams.manage_all'));

grant select on public.exercise_solutions to anon, authenticated;
grant insert, update, delete on public.exercise_solutions to authenticated;
create policy exercise_solutions_select on public.exercise_solutions for select to anon, authenticated
  using (public.can_view_exercise_solution(exercise_id));
create policy exercise_solutions_write on public.exercise_solutions for all to authenticated
  using (exists (select 1 from public.exercises x where x.id = exercise_id
                 and ((x.author_id = (select auth.uid()) and public.has_role('teacher')) or public.has_permission('exams.manage_all'))))
  with check (exists (select 1 from public.exercises x where x.id = exercise_id
                 and ((x.author_id = (select auth.uid()) and public.has_role('teacher')) or public.has_permission('exams.manage_all'))));

grant select on public.exercise_progress to authenticated;
grant insert (exercise_id, status) on public.exercise_progress to authenticated;
grant update (status) on public.exercise_progress to authenticated;
create policy exercise_progress_select on public.exercise_progress for select to authenticated
  using (student_id = (select auth.uid()) or public.is_teacher_of_student(student_id) or public.has_permission('analytics.view'));
create policy exercise_progress_insert on public.exercise_progress for insert to authenticated
  with check (student_id = (select auth.uid()) and public.can_view_exercise(exercise_id));
create policy exercise_progress_update on public.exercise_progress for update to authenticated
  using (student_id = (select auth.uid()))
  with check (student_id = (select auth.uid()));

-- Exams: metadata visible to eligible students; structure only to managers.
grant select on public.exams to anon, authenticated;
grant insert (author_id, course_id, subject_id, level_id, chapter_id, title, description, kind, access_type,
  duration_minutes, opens_at, closes_at, max_attempts, shuffle_questions, shuffle_choices, review_mode,
  results_published_at, passing_score, status) on public.exams to authenticated;
grant update (course_id, subject_id, level_id, chapter_id, title, description, kind, access_type,
  duration_minutes, opens_at, closes_at, max_attempts, shuffle_questions, shuffle_choices, review_mode,
  results_published_at, passing_score, status) on public.exams to authenticated;
grant delete on public.exams to authenticated;
create policy exams_select on public.exams for select to anon, authenticated
  using (
    (author_id = (select auth.uid()) and public.has_role('teacher'))
    or public.has_permission('exams.manage_all')
    or (course_id is not null and public.can_manage_course(course_id))
    or (
      status = 'published'
      and case
        when course_id is not null then public.can_access_course(course_id)
        else access_type = 'free' or public.has_active_subscription(level_id)
      end
    )
  );
create policy exams_insert on public.exams for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and (
      public.has_permission('exams.manage_all')
      or (public.has_permission('courses.create') and (course_id is null or public.can_manage_course(course_id)))
    )
  );
create policy exams_update on public.exams for update to authenticated
  using (public.can_manage_exam(id))
  with check (public.can_manage_exam(id) and (course_id is null or public.can_manage_course(course_id)));
create policy exams_delete on public.exams for delete to authenticated
  using (public.can_manage_exam(id));

grant select, insert, update, delete on public.exam_sections, public.exam_questions to authenticated;
create policy exam_sections_manage on public.exam_sections for all to authenticated
  using (public.can_manage_exam(exam_id)) with check (public.can_manage_exam(exam_id));
create policy exam_questions_manage on public.exam_questions for all to authenticated
  using (public.can_manage_exam(exam_id)) with check (public.can_manage_exam(exam_id));

-- Attempts: created/submitted by server functions only.
grant select on public.exam_attempts to authenticated;
create policy exam_attempts_select on public.exam_attempts for select to authenticated
  using (student_id = (select auth.uid()) or public.can_manage_exam(exam_id));

-- Answers: students autosave their own while the attempt is open.
grant select on public.attempt_answers to authenticated;
grant insert (attempt_id, exam_id, exam_question_id, response) on public.attempt_answers to authenticated;
grant update (response) on public.attempt_answers to authenticated;
create policy attempt_answers_select on public.attempt_answers for select to authenticated
  using (
    exists (select 1 from public.exam_attempts a where a.id = attempt_id and a.student_id = (select auth.uid()))
    or public.can_manage_exam(exam_id)
  );
create policy attempt_answers_insert on public.attempt_answers for insert to authenticated
  with check (public.attempt_is_open(attempt_id));
create policy attempt_answers_update on public.attempt_answers for update to authenticated
  using (public.attempt_is_open(attempt_id))
  with check (public.attempt_is_open(attempt_id));

-- Grades: students only after release; managers always (manual grading via server).
grant select on public.answer_grades to authenticated;
create policy answer_grades_select on public.answer_grades for select to authenticated
  using (exists (
    select 1 from public.attempt_answers aa
    join public.exam_attempts a on a.id = aa.attempt_id
    where aa.id = attempt_answer_id
      and (
        (a.student_id = (select auth.uid()) and public.attempt_review_released(a.id))
        or public.can_manage_exam(a.exam_id)
      )
  ));
