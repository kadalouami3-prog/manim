-- =============================================================================
-- ACADEMY DZ — Migration 14: Exam engine
--
--  * Attempts are started, autosaved, submitted and graded only through the
--    functions below. Students never receive answer keys; every grade is
--    computed inside the database.
--  * Mathematical expressions are compared numerically at several sample
--    points, so "2(x+1)" and "2x+2" are both accepted.
--  * A student's score stays private until the exam's review rule releases it.
--  * Once students have attempted an exam its questions and points are locked.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Expression evaluation (calculator syntax: + - * / ^, parentheses,
--    implicit multiplication, sqrt sin cos tan asin acos atan exp ln log abs,
--    constants pi and e). Returns null for invalid input or outside the domain.
-- -----------------------------------------------------------------------------
create or replace function private.eval_expression(_expr text, _vars text[], _vals float8[])
returns float8
language plpgsql
immutable
parallel safe
set search_path = ''
as $$
declare
  _funcs constant text[] := array['sqrt', 'asin', 'acos', 'atan', 'sin', 'cos', 'tan', 'exp', 'abs', 'log', 'ln', 'pi'];
  _s text;
  _n integer;
  _i integer := 1;
  _c text;
  _m text;
  _f text;
  _kind text;
  _name text;
  _num float8;
  _prev text := '';
  -- tokens
  _tk text[] := '{}';
  _tn text[] := '{}';
  _tv float8[] := '{}';
  -- shunting-yard
  _sk text[] := '{}';
  _sn text[] := '{}';
  _ok text[] := '{}';
  _on text[] := '{}';
  _ov float8[] := '{}';
  _p integer;
  _top integer;
  -- evaluation
  _st float8[] := '{}';
  _a float8;
  _b float8;
  _r float8;
begin
  if _expr is null or char_length(_expr) > 500 then
    return null;
  end if;
  _s := lower(_expr);
  _s := translate(_s, '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹×·÷−–', '01234567890123456789**/--');
  _s := replace(replace(replace(_s, 'π', 'pi'), '√', 'sqrt'), '**', '^');
  _s := regexp_replace(_s, '(\d),(\d)', '\1.\2', 'g');
  _s := regexp_replace(_s, '\s+', '', 'g');
  _n := char_length(_s);
  if _n = 0 then
    return null;
  end if;

  -- Tokenise.
  while _i <= _n loop
    _c := substr(_s, _i, 1);
    _kind := null;
    _name := null;
    _num := null;
    if _c ~ '[0-9.]' then
      _m := substring(substr(_s, _i) from '^(\d+\.?\d*|\.\d+)');
      if _m is null then
        return null;
      end if;
      _kind := 'num';
      _num := _m::float8;
      _i := _i + char_length(_m);
    elsif _c ~ '[a-z]' then
      _m := null;
      foreach _f in array _funcs loop
        if substr(_s, _i, char_length(_f)) = _f then
          _m := _f;
          exit;
        end if;
      end loop;
      if _m = 'pi' then
        _kind := 'num';
        _num := pi();
      elsif _m is not null then
        _kind := 'fn';
        _name := _m;
      elsif _c = any (_vars) then
        _kind := 'var';
        _name := array_position(_vars, _c)::text;
        _m := _c;
      elsif _c = 'e' then
        _kind := 'num';
        _num := exp(1::float8);
        _m := _c;
      else
        return null;
      end if;
      _i := _i + char_length(_m);
    elsif _c in ('+', '-') and _prev in ('', 'op', 'neg', 'fn', '(') then
      _i := _i + 1;
      if _c = '+' then
        continue;
      end if;
      _kind := 'neg';
    elsif _c in ('+', '-', '*', '/', '^') then
      _kind := 'op';
      _name := _c;
      _i := _i + 1;
    elsif _c in ('(', ')') then
      _kind := _c;
      _i := _i + 1;
    else
      return null;
    end if;

    -- Implicit multiplication: 2x, 2(x+1), x sin(x), (x+1)(x-1).
    if _kind in ('num', 'var', 'fn', '(') and _prev in ('num', 'var', ')') then
      _tk := _tk || 'op'::text;
      _tn := _tn || '*'::text;
      _tv := _tv || null::float8;
    end if;
    _tk := _tk || _kind;
    _tn := _tn || _name;
    _tv := _tv || _num;
    _prev := _kind;
    if cardinality(_tk) > 400 then
      return null;
    end if;
  end loop;

  -- Shunting-yard to reverse Polish notation.
  for _i in 1 .. cardinality(_tk) loop
    _kind := _tk[_i];
    if _kind in ('num', 'var') then
      _ok := _ok || _kind; _on := _on || _tn[_i]; _ov := _ov || _tv[_i];
    elsif _kind in ('fn', 'neg', '(') then
      _sk := _sk || _kind; _sn := _sn || _tn[_i];
    elsif _kind = ')' then
      loop
        _top := cardinality(_sk);
        if _top = 0 then
          return null;
        end if;
        exit when _sk[_top] = '(';
        _ok := _ok || _sk[_top]; _on := _on || _sn[_top]; _ov := _ov || null::float8;
        _sk := _sk[1:_top - 1]; _sn := _sn[1:_top - 1];
      end loop;
      _sk := _sk[1:_top - 1]; _sn := _sn[1:_top - 1];
      -- A function applied to a parenthesised argument binds tightly: sin(x)^2 = (sin x)^2.
      _top := cardinality(_sk);
      if _top > 0 and _sk[_top] = 'fn' then
        _ok := _ok || 'fn'::text; _on := _on || _sn[_top]; _ov := _ov || null::float8;
        _sk := _sk[1:_top - 1]; _sn := _sn[1:_top - 1];
      end if;
    else -- binary operator
      _p := case _tn[_i] when '+' then 1 when '-' then 1 when '*' then 2 when '/' then 2 else 5 end;
      loop
        _top := cardinality(_sk);
        exit when _top = 0 or _sk[_top] = '(';
        exit when not (
          (case _sk[_top] when 'neg' then 3 when 'fn' then 4
             else case _sn[_top] when '+' then 1 when '-' then 1 when '*' then 2 when '/' then 2 else 5 end end) > _p
          or ((case _sk[_top] when 'neg' then 3 when 'fn' then 4
             else case _sn[_top] when '+' then 1 when '-' then 1 when '*' then 2 when '/' then 2 else 5 end end) = _p
              and _tn[_i] <> '^')
        );
        _ok := _ok || _sk[_top]; _on := _on || _sn[_top]; _ov := _ov || null::float8;
        _sk := _sk[1:_top - 1]; _sn := _sn[1:_top - 1];
      end loop;
      _sk := _sk || 'op'::text; _sn := _sn || _tn[_i];
    end if;
  end loop;
  for _top in reverse cardinality(_sk) .. 1 loop
    if _sk[_top] = '(' then
      return null;
    end if;
    _ok := _ok || _sk[_top]; _on := _on || _sn[_top]; _ov := _ov || null::float8;
  end loop;

  -- Evaluate.
  for _i in 1 .. cardinality(_ok) loop
    _kind := _ok[_i];
    if _kind = 'num' then
      _st := _st || _ov[_i];
    elsif _kind = 'var' then
      _r := _vals[_on[_i]::integer];
      if _r is null then
        return null;
      end if;
      _st := _st || _r;
    elsif _kind in ('neg', 'fn') then
      _top := cardinality(_st);
      if _top < 1 then
        return null;
      end if;
      _a := _st[_top];
      if _kind = 'neg' then
        _r := -_a;
      else
        _r := case _on[_i]
          when 'sqrt' then case when _a >= 0 then sqrt(_a) end
          when 'sin' then sin(_a)
          when 'cos' then cos(_a)
          when 'tan' then tan(_a)
          when 'asin' then case when abs(_a) <= 1 then asin(_a) end
          when 'acos' then case when abs(_a) <= 1 then acos(_a) end
          when 'atan' then atan(_a)
          when 'exp' then exp(_a)
          when 'abs' then abs(_a)
          when 'ln' then case when _a > 0 then ln(_a) end
          when 'log' then case when _a > 0 then log(_a) end
        end;
      end if;
      if _r is null then
        return null;
      end if;
      _st[_top] := _r;
    else
      _top := cardinality(_st);
      if _top < 2 then
        return null;
      end if;
      _a := _st[_top - 1];
      _b := _st[_top];
      _r := case _on[_i]
        when '+' then _a + _b
        when '-' then _a - _b
        when '*' then _a * _b
        when '/' then case when _b <> 0 then _a / _b end
        when '^' then case
          when _a = 0 and _b < 0 then null
          when _a < 0 and _b <> trunc(_b) then null
          else power(_a, _b) end
      end;
      if _r is null then
        return null;
      end if;
      _st := _st[1:_top - 2] || _r;
    end if;
  end loop;

  if cardinality(_st) <> 1 or _st[1] = 'NaN'::float8 or abs(_st[1]) > 1e300 then
    return null;
  end if;
  return _st[1];
exception when others then
  return null;
end;
$$;

-- Sample points for comparing expressions. Each variable gets a different value.
create or replace function private.expression_samples(_vars text[])
returns setof float8[]
language sql
immutable
parallel safe
set search_path = ''
as $$
  select array(
    select p + (k - 1) * 0.731
    from generate_series(1, greatest(cardinality(_vars), 1)) as k
  )
  from unnest(array[0.5, 1.3, 2.7, 3.9, 0.15, -0.8, -2.2]::float8[]) as p;
$$;

create or replace function private.expression_is_valid(_expr text, _vars text[])
returns boolean
language sql
immutable
parallel safe
set search_path = ''
as $$
  select count(*) >= 4
  from private.expression_samples(_vars) as v
  where private.eval_expression(_expr, _vars, v) is not null;
$$;

-- Equivalent when both evaluate to the same value wherever both are defined,
-- on at least four of the seven sample points.
create or replace function private.expressions_equivalent(_given text, _expected text, _vars text[])
returns boolean
language plpgsql
immutable
parallel safe
set search_path = ''
as $$
declare
  _v float8[];
  _a float8;
  _b float8;
  _valid integer := 0;
begin
  if nullif(btrim(coalesce(_given, '')), '') is null then
    return false;
  end if;
  for _v in select * from private.expression_samples(_vars) loop
    _a := private.eval_expression(_given, _vars, _v);
    _b := private.eval_expression(_expected, _vars, _v);
    continue when _a is null or _b is null;
    if abs(_a - _b) > 1e-6 * greatest(1, abs(_a), abs(_b)) then
      return false;
    end if;
    _valid := _valid + 1;
  end loop;
  return _valid >= 4;
end;
$$;

grant execute on function private.eval_expression(text, text[], float8[]) to authenticated, service_role;
grant execute on function private.expression_samples(text[]) to authenticated, service_role;
grant execute on function private.expression_is_valid(text, text[]) to authenticated, service_role;
grant execute on function private.expressions_equivalent(text, text, text[]) to authenticated, service_role;

-- Teachers can check an expression while writing an answer key.
create or replace function public.check_expression(_expr text, _vars text[] default '{x}')
returns boolean
language sql
immutable
set search_path = ''
as $$
  select private.expression_is_valid(_expr, coalesce(_vars, '{x}'));
$$;
revoke execute on function public.check_expression(text, text[]) from public;
grant execute on function public.check_expression(text, text[]) to authenticated, service_role;

-- Answer keys: choices of the same question, valid variables and expressions.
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
  if exists (select 1 from unnest(new.expression_variables) v where v !~ '^[a-df-z]$') then
    raise exception 'invalid_variables' using errcode = '22023';
  end if;
  if new.expression_answer is not null and not private.expression_is_valid(new.expression_answer, new.expression_variables) then
    raise exception 'invalid_expression' using errcode = '22023';
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2. Grading
-- -----------------------------------------------------------------------------
create or replace function private.normalize_answer(_s text, _case_sensitive boolean)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select regexp_replace(
    regexp_replace(
      btrim(case when _case_sensitive then coalesce(_s, '') else public.normalize_search_text(_s) end),
      '[.!?؟،؛]+$', ''),
    '\s+', ' ', 'g');
$$;

-- Whether a question can be graded automatically (or is an essay).
create or replace function private.question_key_usable(_question_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case q.type
      when 'essay' then true
      when 'single_choice' then cardinality(k.correct_choice_ids) = 1
        and (select count(*) from public.question_choices c where c.question_id = q.id) >= 2
      when 'multiple_choice' then cardinality(k.correct_choice_ids) >= 1
        and (select count(*) from public.question_choices c where c.question_id = q.id) >= 2
      when 'true_false' then k.correct_boolean is not null
      when 'short_answer' then cardinality(k.accepted_answers) >= 1
      when 'numeric' then k.numeric_answer is not null
      when 'math_expression' then k.expression_answer is not null
    end
    from public.questions q
    left join public.question_answer_keys k on k.question_id = q.id
    where q.id = _question_id
  ), false);
$$;

-- graded = false means a teacher must grade it (a written answer).
-- numeric_tolerance is absolute, or a fraction of the answer when relative.
create or replace function private.grade_response(_question_id uuid, _response jsonb, _max numeric)
returns table (graded boolean, is_correct boolean, points numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _type public.question_type;
  _k public.question_answer_keys%rowtype;
  _ok boolean := false;
  _given text[];
  _expected text[];
  _val float8;
  _txt text;
  _tol float8;
begin
  select q.type into _type from public.questions q where q.id = _question_id;
  select * into _k from public.question_answer_keys where question_id = _question_id;
  _response := coalesce(_response, '{}'::jsonb);

  if _type = 'essay' then
    if nullif(btrim(coalesce(_response ->> 'text', '')), '') is null then
      return query select true, false, 0::numeric;
    else
      return query select false, null::boolean, 0::numeric;
    end if;
    return;
  end if;

  if _k.question_id is not null then
    case _type
      when 'single_choice', 'multiple_choice' then
        if jsonb_typeof(_response -> 'choice_ids') = 'array' then
          select coalesce(array_agg(distinct value order by value), '{}') into _given
          from jsonb_array_elements_text(_response -> 'choice_ids');
          select coalesce(array_agg(distinct c::text order by c::text), '{}') into _expected
          from unnest(_k.correct_choice_ids) as c;
          _ok := cardinality(_expected) > 0 and _given = _expected;
        end if;
      when 'true_false' then
        _ok := jsonb_typeof(_response -> 'value') = 'boolean'
          and _k.correct_boolean is not null
          and (_response ->> 'value')::boolean = _k.correct_boolean;
      when 'short_answer' then
        _txt := private.normalize_answer(_response ->> 'text', _k.case_sensitive);
        _ok := _txt <> '' and exists (
          select 1 from unnest(_k.accepted_answers) a
          where private.normalize_answer(a, _k.case_sensitive) = _txt
        );
      when 'numeric' then
        _val := private.eval_expression(_response ->> 'value', '{}', '{}');
        if _val is not null and _k.numeric_answer is not null then
          _tol := case when _k.tolerance_is_relative
                       then _k.numeric_tolerance * abs(_k.numeric_answer)
                       else _k.numeric_tolerance end;
          _ok := abs(_val - _k.numeric_answer::float8)
                 <= greatest(_tol, 1e-9 * greatest(1, abs(_k.numeric_answer::float8)));
        end if;
      when 'math_expression' then
        _ok := _k.expression_answer is not null
          and private.expressions_equivalent(_response ->> 'expression', _k.expression_answer, _k.expression_variables);
      else
        _ok := false;
    end case;
  end if;

  return query select true, _ok, case when _ok then _max else 0::numeric end;
end;
$$;

-- Recomputes an attempt's score and state from its grades. Ungraded answers
-- (written answers awaiting a teacher) keep it in "submitted".
create or replace function private.refresh_attempt(_attempt_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _a public.exam_attempts%rowtype;
  _pending boolean;
  _score numeric;
  _passing numeric;
begin
  select * into _a from public.exam_attempts where id = _attempt_id;
  if not found or _a.status = 'in_progress' then
    return;
  end if;
  select exists (
    select 1 from public.attempt_answers aa
    where aa.attempt_id = _a.id
      and not exists (select 1 from public.answer_grades g where g.attempt_answer_id = aa.id)
  ) into _pending;
  select coalesce(sum(g.points_awarded), 0) into _score
  from public.attempt_answers aa
  join public.answer_grades g on g.attempt_answer_id = aa.id
  where aa.attempt_id = _a.id;

  update public.exam_attempts
     set score = _score,
         needs_manual_grading = _pending,
         status = case when _pending then 'submitted'::public.attempt_status else 'graded'::public.attempt_status end,
         graded_at = case when _pending then null else now() end
   where id = _a.id;

  if not _pending and coalesce(_a.max_score, 0) > 0 then
    select coalesce(e.passing_score, 50) into _passing from public.exams e where e.id = _a.exam_id;
    if _score * 100 / _a.max_score >= _passing then
      perform private.award_points(_a.student_id, 20, 'exam_passed', _a.exam_id);
    end if;
  end if;
  perform private.evaluate_achievements(_a.student_id);
end;
$$;

-- Closes an attempt: unanswered questions are recorded as empty, every
-- automatically gradable answer is graded, points are awarded.
create or replace function private.finalize_attempt(_attempt_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _a public.exam_attempts%rowtype;
  _e public.exams%rowtype;
  _r record;
  _g record;
  _pending boolean;
begin
  select * into _a from public.exam_attempts where id = _attempt_id for update;
  if not found or _a.status <> 'in_progress' then
    return;
  end if;
  select * into _e from public.exams where id = _a.exam_id;

  insert into public.attempt_answers (attempt_id, exam_id, exam_question_id, response)
  select _a.id, _a.exam_id, q, '{}'::jsonb
  from unnest(_a.question_order) as q
  where exists (select 1 from public.exam_questions eq where eq.id = q and eq.exam_id = _a.exam_id)
  on conflict (attempt_id, exam_question_id) do nothing;

  for _r in
    select aa.id as answer_id, aa.response, eq.question_id, eq.points
    from public.attempt_answers aa
    join public.exam_questions eq on eq.id = aa.exam_question_id
    where aa.attempt_id = _a.id
  loop
    select * into _g from private.grade_response(_r.question_id, _r.response, _r.points);
    if _g.graded then
      insert into public.answer_grades (attempt_answer_id, is_correct, points_awarded, auto_graded)
      values (_r.answer_id, _g.is_correct, _g.points, true)
      on conflict (attempt_answer_id) do update
        set is_correct = excluded.is_correct, points_awarded = excluded.points_awarded,
            auto_graded = true, graded_by = null, feedback = null, graded_at = now();
    end if;
  end loop;

  update public.exam_attempts
     set status = 'submitted',
         submitted_at = case when deadline_at is not null and now() > deadline_at then deadline_at else now() end,
         max_score = (select coalesce(sum(eq.points), 0) from public.exam_questions eq where eq.id = any (_a.question_order))
   where id = _a.id;

  perform private.bump_activity(_a.student_id, 'exams_submitted', 1);
  perform private.award_points(_a.student_id, 10, 'exam_submitted', _a.exam_id);
  perform private.refresh_attempt(_a.id);

  select needs_manual_grading into _pending from public.exam_attempts where id = _a.id;
  if _pending then
    insert into public.notifications (user_id, kind, title, link, data)
    values (
      _e.author_id, 'grading_needed',
      left('إجابة تحتاج إلى تصحيح: ' || _e.title, 200),
      '/dashboard/teacher/exams/' || _e.id::text || '/attempts/' || _a.id::text,
      jsonb_build_object('exam_id', _e.id, 'attempt_id', _a.id)
    );
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. Student API
-- -----------------------------------------------------------------------------
create or replace function public.start_exam_attempt(_exam_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := (select auth.uid());
  _e public.exams%rowtype;
  _open public.exam_attempts%rowtype;
  _count integer;
  _order uuid[];
  _deadline timestamptz;
  _id uuid;
  _problem text;
begin
  if _uid is null or not exists (select 1 from public.profiles where id = _uid and status = 'active') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if not public.can_take_exam(_exam_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  -- One start at a time per student and exam.
  perform pg_advisory_xact_lock(hashtextextended(_exam_id::text || _uid::text, 0));
  select * into _e from public.exams where id = _exam_id;

  select * into _open from public.exam_attempts
   where exam_id = _exam_id and student_id = _uid and status = 'in_progress';
  if found then
    if (_open.deadline_at is null or now() <= _open.deadline_at)
       and (_e.closes_at is null or now() <= _e.closes_at) then
      return _open.id;
    end if;
    -- Time is over: close it. If no new attempt can start, the closed one is
    -- returned (raising would also undo the closing).
    perform private.finalize_attempt(_open.id);
  end if;

  select count(*) into _count from public.exam_attempts where exam_id = _exam_id and student_id = _uid;
  select array_agg(eq.id order by
           case when _e.shuffle_questions then random() else 0 end,
           coalesce(s.sort_order, -1), eq.sort_order, eq.id)
    into _order
  from public.exam_questions eq
  left join public.exam_sections s on s.id = eq.section_id
  where eq.exam_id = _exam_id;

  _problem := case
    when _e.opens_at is not null and now() < _e.opens_at then 'exam_not_open'
    when _e.closes_at is not null and now() >= _e.closes_at then 'exam_closed'
    when _e.max_attempts is not null and _count >= _e.max_attempts then 'no_attempts_left'
    when _order is null then 'exam_empty'
  end;
  if _problem is not null then
    if _open.id is not null then
      return _open.id;
    end if;
    raise exception '%', _problem using errcode = '55000';
  end if;

  if _e.duration_minutes is not null then
    _deadline := now() + make_interval(mins => _e.duration_minutes);
  end if;
  if _e.closes_at is not null then
    _deadline := least(coalesce(_deadline, _e.closes_at), _e.closes_at);
  end if;

  insert into public.exam_attempts (exam_id, student_id, attempt_number, deadline_at, question_order)
  values (_exam_id, _uid, _count + 1, _deadline, _order)
  returning id into _id;
  return _id;
end;
$$;

-- The question paper of an open attempt, without answer keys.
create or replace function public.get_attempt_paper(_attempt_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _a public.exam_attempts%rowtype;
  _e public.exams%rowtype;
  _qs jsonb;
begin
  select * into _a from public.exam_attempts where id = _attempt_id and student_id = (select auth.uid());
  if not found then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if _a.status <> 'in_progress' then
    raise exception 'attempt_closed' using errcode = '55000';
  end if;
  select * into _e from public.exams where id = _a.exam_id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', eq.id,
           'points', eq.points,
           'type', q.type,
           'prompt', q.prompt,
           'image_path', q.image_path,
           'section', s.title,
           'choices', case when q.type in ('single_choice', 'multiple_choice') then (
               select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'label', c.label)
                        order by case when _e.shuffle_choices then md5(_a.choice_seed::text || c.id::text) end,
                                 c.sort_order, c.id), '[]'::jsonb)
               from public.question_choices c where c.question_id = q.id)
             else '[]'::jsonb end,
           'unit', case when q.type = 'numeric' then (select k.unit from public.question_answer_keys k where k.question_id = q.id) end,
           'variables', case when q.type = 'math_expression'
             then (select to_jsonb(k.expression_variables) from public.question_answer_keys k where k.question_id = q.id) end,
           'response', aa.response
         ) order by array_position(_a.question_order, eq.id)), '[]'::jsonb)
    into _qs
  from public.exam_questions eq
  join public.questions q on q.id = eq.question_id
  left join public.exam_sections s on s.id = eq.section_id
  left join public.attempt_answers aa on aa.attempt_id = _a.id and aa.exam_question_id = eq.id
  where eq.id = any (_a.question_order);

  return jsonb_build_object(
    'attempt', jsonb_build_object(
      'id', _a.id, 'exam_id', _a.exam_id, 'attempt_number', _a.attempt_number, 'started_at', _a.started_at,
      'deadline_at', case
        when _a.deadline_at is null then _e.closes_at
        when _e.closes_at is null then _a.deadline_at
        else least(_a.deadline_at, _e.closes_at) end,
      'now', now()),
    'exam', jsonb_build_object('id', _e.id, 'title', _e.title, 'description', _e.description, 'kind', _e.kind),
    'questions', _qs
  );
end;
$$;

-- Autosave of one answer while the attempt is open.
create or replace function public.save_attempt_answer(_attempt_id uuid, _exam_question_id uuid, _response jsonb)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  _a public.exam_attempts%rowtype;
begin
  if not public.attempt_is_open(_attempt_id) then
    raise exception 'attempt_closed' using errcode = '55000';
  end if;
  select * into _a from public.exam_attempts where id = _attempt_id;
  if _exam_question_id is null or not (_exam_question_id = any (_a.question_order)) then
    raise exception 'Unknown question' using errcode = '22023';
  end if;
  if _response is null or jsonb_typeof(_response) <> 'object' or pg_column_size(_response) > 20000 then
    raise exception 'Invalid answer' using errcode = '22023';
  end if;
  insert into public.attempt_answers (attempt_id, exam_id, exam_question_id, response)
  values (_a.id, _a.exam_id, _exam_question_id, _response)
  on conflict (attempt_id, exam_question_id) do update set response = excluded.response;
  return now();
end;
$$;

-- Submission by the student (also accepted after the deadline: answers saved
-- in time are kept, nothing can be added).
create or replace function public.submit_exam_attempt(_attempt_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.exam_attempts where id = _attempt_id and student_id = (select auth.uid())) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  perform private.finalize_attempt(_attempt_id);
end;
$$;

-- The student's attempts; the score appears only once the review is released.
create or replace function public.get_my_attempts(_exam_id uuid default null)
returns table (
  attempt_id uuid, exam_id uuid, exam_title text, attempt_number smallint, status public.attempt_status,
  started_at timestamptz, deadline_at timestamptz, submitted_at timestamptz,
  score numeric, max_score numeric, released boolean, passing_score numeric
)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.exam_id, e.title, a.attempt_number, a.status, a.started_at, a.deadline_at, a.submitted_at,
         case when public.attempt_review_released(a.id) then a.score end,
         a.max_score, public.attempt_review_released(a.id), e.passing_score
  from public.exam_attempts a
  join public.exams e on e.id = a.exam_id
  where a.student_id = (select auth.uid())
    and (_exam_id is null or a.exam_id = _exam_id)
  order by a.started_at desc
  limit 200;
$$;

-- Corrections of a submitted attempt: for the student once released, always
-- for the exam's managers.
create or replace function public.get_attempt_review(_attempt_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  _a public.exam_attempts%rowtype;
  _e public.exams%rowtype;
  _manager boolean;
  _released boolean;
  _qs jsonb;
  _summary jsonb;
begin
  select * into _a from public.exam_attempts where id = _attempt_id;
  if not found then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  _manager := public.can_manage_exam(_a.exam_id);
  if not _manager and _a.student_id is distinct from (select auth.uid()) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select * into _e from public.exams where id = _a.exam_id;
  _released := public.attempt_review_released(_a.id);

  _summary := jsonb_build_object(
    'id', _a.id, 'exam_id', _a.exam_id, 'student_id', _a.student_id, 'attempt_number', _a.attempt_number,
    'status', _a.status, 'started_at', _a.started_at, 'submitted_at', _a.submitted_at,
    'needs_manual_grading', _a.needs_manual_grading, 'max_score', _a.max_score,
    'student_name', (select p.full_name from public.profiles p where p.id = _a.student_id));

  if _a.status = 'in_progress' or (not _manager and not _released) then
    return jsonb_build_object(
      'released', false, 'manager', _manager, 'attempt', _summary,
      'exam', jsonb_build_object('id', _e.id, 'title', _e.title, 'review_mode', _e.review_mode, 'closes_at', _e.closes_at));
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', eq.id,
           'answer_id', aa.id,
           'points', eq.points,
           'type', q.type,
           'prompt', q.prompt,
           'image_path', q.image_path,
           'choices', case when q.type in ('single_choice', 'multiple_choice') then (
               select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'label', c.label,
                        'correct', c.id = any (coalesce(k.correct_choice_ids, '{}'))) order by c.sort_order, c.id), '[]'::jsonb)
               from public.question_choices c where c.question_id = q.id)
             else '[]'::jsonb end,
           'response', coalesce(aa.response, '{}'::jsonb),
           'grade', case when g.attempt_answer_id is null then null else jsonb_build_object(
               'points', g.points_awarded, 'is_correct', g.is_correct, 'feedback', g.feedback, 'auto', g.auto_graded) end,
           'key', jsonb_build_object(
               'boolean', k.correct_boolean, 'accepted', to_jsonb(coalesce(k.accepted_answers, '{}')),
               'numeric', k.numeric_answer, 'tolerance', k.numeric_tolerance, 'relative', k.tolerance_is_relative,
               'unit', k.unit, 'expression', k.expression_answer),
           'explanation', k.explanation
         ) order by array_position(_a.question_order, eq.id)), '[]'::jsonb)
    into _qs
  from public.exam_questions eq
  join public.questions q on q.id = eq.question_id
  left join public.question_answer_keys k on k.question_id = q.id
  left join public.attempt_answers aa on aa.attempt_id = _a.id and aa.exam_question_id = eq.id
  left join public.answer_grades g on g.attempt_answer_id = aa.id
  where eq.id = any (_a.question_order);

  return jsonb_build_object(
    'released', true, 'manager', _manager,
    'attempt', _summary || jsonb_build_object('score', _a.score, 'graded_at', _a.graded_at),
    'exam', jsonb_build_object('id', _e.id, 'title', _e.title, 'review_mode', _e.review_mode,
                               'passing_score', _e.passing_score, 'closes_at', _e.closes_at),
    'questions', _qs);
end;
$$;

-- -----------------------------------------------------------------------------
-- 4. Teacher API
-- -----------------------------------------------------------------------------
create or replace function public.get_exam_attempts(_exam_id uuid)
returns table (
  attempt_id uuid, student_id uuid, student_name text, attempt_number smallint, status public.attempt_status,
  started_at timestamptz, deadline_at timestamptz, submitted_at timestamptz, score numeric, max_score numeric,
  needs_manual_grading boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.can_manage_exam(_exam_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return query
    select a.id, a.student_id, p.full_name, a.attempt_number, a.status, a.started_at, a.deadline_at,
           a.submitted_at, a.score, a.max_score, a.needs_manual_grading
    from public.exam_attempts a
    join public.profiles p on p.id = a.student_id
    where a.exam_id = _exam_id
    order by a.needs_manual_grading desc, a.submitted_at desc nulls first, a.started_at desc;
end;
$$;

-- Closes attempts whose time is over (students who left without submitting).
create or replace function public.close_expired_attempts(_exam_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  _id uuid;
  _n integer := 0;
begin
  if not public.can_manage_exam(_exam_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  for _id in
    select a.id from public.exam_attempts a
    join public.exams e on e.id = a.exam_id
    where a.exam_id = _exam_id and a.status = 'in_progress'
      and ((a.deadline_at is not null and now() > a.deadline_at + interval '30 seconds')
           or (e.closes_at is not null and now() > e.closes_at + interval '30 seconds'))
  loop
    perform private.finalize_attempt(_id);
    _n := _n + 1;
  end loop;
  return _n;
end;
$$;

-- Manual grading (written answers) and overrides of automatic grades.
create or replace function public.grade_attempt_answer(_attempt_answer_id uuid, _points numeric, _feedback text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _r record;
  _was_graded boolean;
  _now_graded boolean;
begin
  select aa.id, aa.attempt_id, a.exam_id, a.student_id, a.status, eq.points as max_points, e.title
    into _r
  from public.attempt_answers aa
  join public.exam_attempts a on a.id = aa.attempt_id
  join public.exam_questions eq on eq.id = aa.exam_question_id
  join public.exams e on e.id = a.exam_id
  where aa.id = _attempt_answer_id;
  if not found then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if not public.can_manage_exam(_r.exam_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if _r.status = 'in_progress' then
    raise exception 'attempt_open' using errcode = '55000';
  end if;
  if _points is null or _points < 0 or _points > _r.max_points then
    raise exception 'invalid_points' using errcode = '22023';
  end if;

  _was_graded := _r.status = 'graded';
  insert into public.answer_grades (attempt_answer_id, is_correct, points_awarded, auto_graded, feedback, graded_by, graded_at)
  values (_attempt_answer_id,
          case when _points >= _r.max_points then true when _points = 0 then false end,
          _points, false, left(nullif(btrim(_feedback), ''), 5000), (select auth.uid()), now())
  on conflict (attempt_answer_id) do update
    set is_correct = excluded.is_correct, points_awarded = excluded.points_awarded, auto_graded = false,
        feedback = excluded.feedback, graded_by = excluded.graded_by, graded_at = now();

  perform private.refresh_attempt(_r.attempt_id);
  perform private.write_audit('grade', 'exam_attempts', _r.attempt_id::text,
    jsonb_build_object('answer_id', _attempt_answer_id, 'points', _points));

  select status = 'graded' into _now_graded from public.exam_attempts where id = _r.attempt_id;
  if _now_graded and not _was_graded and public.attempt_review_released(_r.attempt_id) then
    insert into public.notifications (user_id, kind, title, link, data)
    values (_r.student_id, 'exam_graded', left('تم تصحيح امتحانك: ' || _r.title, 200),
            '/exams/' || _r.exam_id::text || '/attempts/' || _r.attempt_id::text,
            jsonb_build_object('exam_id', _r.exam_id, 'attempt_id', _r.attempt_id));
  end if;
end;
$$;

-- Re-runs automatic grading after an answer key was corrected (teacher
-- grades are kept).
create or replace function public.regrade_exam(_exam_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  _r record;
  _g record;
  _attempt uuid;
  _n integer := 0;
begin
  if not public.can_manage_exam(_exam_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  for _r in
    select aa.id as answer_id, aa.response, eq.question_id, eq.points
    from public.attempt_answers aa
    join public.exam_attempts a on a.id = aa.attempt_id
    join public.exam_questions eq on eq.id = aa.exam_question_id
    left join public.answer_grades g on g.attempt_answer_id = aa.id
    where a.exam_id = _exam_id and a.status <> 'in_progress' and (g.attempt_answer_id is null or g.auto_graded)
  loop
    select * into _g from private.grade_response(_r.question_id, _r.response, _r.points);
    if _g.graded then
      insert into public.answer_grades (attempt_answer_id, is_correct, points_awarded, auto_graded)
      values (_r.answer_id, _g.is_correct, _g.points, true)
      on conflict (attempt_answer_id) do update
        set is_correct = excluded.is_correct, points_awarded = excluded.points_awarded, graded_at = now();
    end if;
  end loop;
  for _attempt in select id from public.exam_attempts where exam_id = _exam_id and status <> 'in_progress' loop
    perform private.refresh_attempt(_attempt);
    _n := _n + 1;
  end loop;
  perform private.write_audit('regrade', 'exams', _exam_id::text, jsonb_build_object('attempts', _n));
  return _n;
end;
$$;

-- Releases corrections of an exam reviewed "manually" and tells its students.
create or replace function public.publish_exam_results(_exam_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  _e public.exams%rowtype;
  _n integer;
begin
  if not public.can_manage_exam(_exam_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select * into _e from public.exams where id = _exam_id;
  if _e.review_mode <> 'manual' then
    raise exception 'not_manual_review' using errcode = '22023';
  end if;
  if exists (select 1 from public.exam_attempts where exam_id = _exam_id and status = 'submitted') then
    raise exception 'grading_pending' using errcode = '55000';
  end if;
  update public.exams set results_published_at = now() where id = _exam_id;

  insert into public.notifications (user_id, kind, title, link, data)
  select distinct on (a.student_id) a.student_id, 'exam_results', left('نتائج الامتحان متاحة: ' || _e.title, 200),
         '/exams/' || _e.id::text, jsonb_build_object('exam_id', _e.id)
  from public.exam_attempts a
  where a.exam_id = _exam_id and a.status = 'graded';
  get diagnostics _n = row_count;
  perform private.write_audit('publish_results', 'exams', _exam_id::text, jsonb_build_object('students', _n));
  return _n;
end;
$$;

revoke execute on function public.start_exam_attempt(uuid) from public;
revoke execute on function public.get_attempt_paper(uuid) from public;
revoke execute on function public.save_attempt_answer(uuid, uuid, jsonb) from public;
revoke execute on function public.submit_exam_attempt(uuid) from public;
revoke execute on function public.get_my_attempts(uuid) from public;
revoke execute on function public.get_attempt_review(uuid) from public;
revoke execute on function public.get_exam_attempts(uuid) from public;
revoke execute on function public.close_expired_attempts(uuid) from public;
revoke execute on function public.grade_attempt_answer(uuid, numeric, text) from public;
revoke execute on function public.regrade_exam(uuid) from public;
revoke execute on function public.publish_exam_results(uuid) from public;
grant execute on function public.start_exam_attempt(uuid) to authenticated, service_role;
grant execute on function public.get_attempt_paper(uuid) to authenticated, service_role;
grant execute on function public.save_attempt_answer(uuid, uuid, jsonb) to authenticated, service_role;
grant execute on function public.submit_exam_attempt(uuid) to authenticated, service_role;
grant execute on function public.get_my_attempts(uuid) to authenticated, service_role;
grant execute on function public.get_attempt_review(uuid) to authenticated, service_role;
grant execute on function public.get_exam_attempts(uuid) to authenticated, service_role;
grant execute on function public.close_expired_attempts(uuid) to authenticated, service_role;
grant execute on function public.grade_attempt_answer(uuid, numeric, text) to authenticated, service_role;
grant execute on function public.regrade_exam(uuid) to authenticated, service_role;
grant execute on function public.publish_exam_results(uuid) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 5. Privileges and integrity guards
-- -----------------------------------------------------------------------------
-- Scores are read through get_my_attempts / get_exam_attempts / get_attempt_review.
revoke select on public.exam_attempts from authenticated;
grant select (id, exam_id, student_id, attempt_number, status, started_at, deadline_at, submitted_at,
  graded_at, max_score, needs_manual_grading) on public.exam_attempts to authenticated;

-- Answers are written only through save_attempt_answer (checks the paper).
revoke insert, update on public.attempt_answers from authenticated;

-- An exam can be published only when it has questions and every question
-- can be graded.
create or replace function private.guard_exam_publication()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'published' and (tg_op = 'INSERT' or old.status <> 'published') then
    if tg_op = 'INSERT' or not exists (select 1 from public.exam_questions where exam_id = new.id) then
      raise exception 'exam_empty' using errcode = '22023';
    end if;
    if exists (
      select 1 from public.exam_questions eq
      where eq.exam_id = new.id and not private.question_key_usable(eq.question_id)
    ) then
      raise exception 'exam_key_missing' using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;
create trigger exams_guard_publication before insert or update of status on public.exams
  for each row execute function private.guard_exam_publication();

-- Questions and points are frozen once students have attempted the exam
-- (reordering stays possible; it only affects new attempts).
create or replace function private.guard_exam_questions()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _exam uuid := coalesce(new.exam_id, old.exam_id);
begin
  if tg_op = 'UPDATE' and new.points = old.points and new.question_id = old.question_id and new.exam_id = old.exam_id then
    return new;
  end if;
  -- Deleting the whole exam cascades here after the exam row is gone.
  if exists (select 1 from public.exams where id = _exam)
     and exists (select 1 from public.exam_attempts where exam_id = _exam) then
    raise exception 'exam_has_attempts' using errcode = '55000';
  end if;
  return coalesce(new, old);
end;
$$;
create trigger exam_questions_guard_attempts before insert or update or delete on public.exam_questions
  for each row execute function private.guard_exam_questions();

-- -----------------------------------------------------------------------------
-- 6. Question images: readable by students who sat an exam containing the
--    question, and by teachers when the question is shared.
-- -----------------------------------------------------------------------------
create or replace function private.can_read_question_image(_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.questions q
    where q.image_path = _name
      and (
        (q.is_shared and public.has_role('teacher'))
        or exists (
          select 1 from public.exam_questions eq
          join public.exam_attempts a on a.exam_id = eq.exam_id
          where eq.question_id = q.id and a.student_id = (select auth.uid()) and eq.id = any (a.question_order)
        )
        or exists (
          select 1 from public.exam_questions eq
          where eq.question_id = q.id and public.can_manage_exam(eq.exam_id)
        )
      )
  );
$$;
grant execute on function private.can_read_question_image(text) to authenticated, service_role;

create policy "question_images_read_exam" on storage.objects for select to authenticated
  using (bucket_id = 'question-images' and private.can_read_question_image(name));

-- -----------------------------------------------------------------------------
-- 7. Exercise search (same matching rules as the course catalogue)
-- -----------------------------------------------------------------------------
create or replace function public.search_exercises(_q text)
returns setof public.exercises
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
  select x.*
  from public.exercises x, q
  where q.query is not null and x.search_vector @@ q.query
  order by ts_rank(x.search_vector, q.query) desc, x.published_at desc nulls last;
$$;
revoke all on function public.search_exercises(text) from public;
grant execute on function public.search_exercises(text) to anon, authenticated, service_role;

-- Aggregate progress on an exercise for its author (individual rows stay private).
create or replace function public.get_exercise_stats(_exercise_id uuid)
returns table (attempted bigint, solved bigint, needs_help bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.exercises x
    where x.id = _exercise_id
      and ((x.author_id = (select auth.uid()) and public.has_role('teacher'))
           or public.has_permission('exams.manage_all')
           or (x.course_id is not null and public.can_manage_course(x.course_id)))
  ) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return query
    select count(*), count(*) filter (where p.status = 'solved'), count(*) filter (where p.status = 'needs_help')
    from public.exercise_progress p where p.exercise_id = _exercise_id;
end;
$$;
revoke execute on function public.get_exercise_stats(uuid) from public;
grant execute on function public.get_exercise_stats(uuid) to authenticated, service_role;

notify pgrst, 'reload schema';
