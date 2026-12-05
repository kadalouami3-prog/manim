-- =============================================================================
-- ACADEMY DZ — Exam engine (phase 5)
--
--  * Safe math-expression evaluator (no dynamic SQL): tokenizer → RPN → value.
--    Used to grade "math_expression" questions by comparing the student's
--    expression with the key at several sample points.
--  * Server-side grading of every automatic question type.
--  * Attempt lifecycle: start (timer, randomisation, attempt limit), paper
--    without answer keys, autosave, submit, automatic close after the deadline.
--  * Manual grading (essays, overrides), results release with notifications,
--    review data (corrections only when the exam's review rule allows).
--  * Guards: teachers cannot publish stand-alone exams/exercises without review;
--    an exam's question list is frozen once students have attempts.
--
-- Error messages raised with errcode P0001 are stable codes that the web app
-- translates (exam_not_open, no_attempts_left, exam_empty, attempt_closed, …).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Math expressions
-- -----------------------------------------------------------------------------

-- Splits an expression into tokens:
--   n:<number>  v:<variable>  c:pi|e  f:<function>  + - * / ^ ( )
-- Implicit multiplication ("2x", "3(x+1)", "x sin(x)", ")(") is made explicit.
create or replace function private.math_tokenize(_expr text, _vars text[])
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  _functions constant text[] := array['asin','acos','atan','sinh','cosh','tanh','sqrt',
                                      'sin','cos','tan','exp','log','abs','ln'];
  _s text;
  _i integer := 1;
  _len integer;
  _ch text;
  _word text;
  _raw text[] := '{}';
  _out text[] := '{}';
  _tok text;
  _prev text;
  _k integer;
  _found boolean;
begin
  if _expr is null or char_length(_expr) > 500 then
    raise exception 'invalid_expression' using errcode = '22023';
  end if;
  _s := lower(_expr);
  -- Arabic-Indic digits, Arabic decimal comma and common typography.
  _s := translate(_s, '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹٫×·÷−–', '01234567890123456789.**/--');
  _s := replace(_s, '**', '^');
  _s := replace(_s, 'π', 'pi');
  _s := replace(_s, '√', 'sqrt');
  _s := replace(_s, '\cdot', '*');
  _s := replace(_s, '\times', '*');
  _s := replace(_s, '\left', '');
  _s := replace(_s, '\right', '');
  _s := replace(_s, '\', '');
  _s := translate(_s, '{}[]', '()()');
  _s := replace(_s, ',', '.');
  _len := char_length(_s);

  while _i <= _len loop
    _ch := substr(_s, _i, 1);
    if _ch ~ '\s' then
      _i := _i + 1;
    elsif _ch ~ '[0-9.]' then
      _word := substring(substr(_s, _i) from '^([0-9]*\.?[0-9]*(e[-+]?[0-9]+)?)');
      if _word = '.' or _word = '' or _word !~ '[0-9]' then
        raise exception 'invalid_expression' using errcode = '22023';
      end if;
      _raw := _raw || ('n:' || _word);
      _i := _i + char_length(_word);
    elsif _ch ~ '[a-z]' then
      _word := substring(substr(_s, _i) from '^[a-z]+');
      _i := _i + char_length(_word);
      -- Greedy split of a run of letters into functions, constants, variables.
      while _word <> '' loop
        _found := false;
        -- _functions is ordered longest-first, so "sinh" wins over "sin".
        foreach _tok in array _functions loop
          if left(_word, char_length(_tok)) = _tok then
            _raw := _raw || ('f:' || _tok);
            _word := substr(_word, char_length(_tok) + 1);
            _found := true;
            exit;
          end if;
        end loop;
        continue when _found;
        if left(_word, 2) = 'pi' then
          _raw := _raw || 'c:pi'::text;
          _word := substr(_word, 3);
        elsif left(_word, 1) = any (_vars) then
          _raw := _raw || ('v:' || left(_word, 1));
          _word := substr(_word, 2);
        elsif left(_word, 1) = 'e' then
          _raw := _raw || 'c:e'::text;
          _word := substr(_word, 2);
        else
          raise exception 'invalid_expression' using errcode = '22023';
        end if;
      end loop;
    elsif _ch in ('+', '-', '*', '/', '^', '(', ')') then
      _raw := _raw || _ch;
      _i := _i + 1;
    else
      raise exception 'invalid_expression' using errcode = '22023';
    end if;
  end loop;

  if cardinality(_raw) = 0 or cardinality(_raw) > 300 then
    raise exception 'invalid_expression' using errcode = '22023';
  end if;

  -- Insert implicit multiplications.
  _prev := null;
  for _k in 1 .. cardinality(_raw) loop
    _tok := _raw[_k];
    if _prev is not null
       and (_prev ~ '^[nvc]:' or _prev = ')')
       and (_tok ~ '^[nvcf]:' or _tok = '(') then
      _out := _out || '*'::text;
    end if;
    _out := _out || _tok;
    _prev := _tok;
  end loop;
  return _out;
end;
$$;

-- Shunting-yard: tokens → reverse Polish notation. Unary minus becomes "neg".
create or replace function private.math_to_rpn(_tokens text[])
returns text[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  _out text[] := '{}';
  _ops text[] := '{}';
  _tok text;
  _prev text := null;
  _top text;
  _expect_operand boolean := true;
  _prec integer;
  _top_prec integer;
begin
  foreach _tok in array _tokens loop
    if _tok ~ '^[nvc]:' then
      if not _expect_operand then raise exception 'invalid_expression' using errcode = '22023'; end if;
      _out := _out || _tok;
      _expect_operand := false;
    elsif _tok ~ '^f:' then
      if not _expect_operand then raise exception 'invalid_expression' using errcode = '22023'; end if;
      _ops := _ops || _tok;
    elsif _tok = '(' then
      if not _expect_operand then raise exception 'invalid_expression' using errcode = '22023'; end if;
      _ops := _ops || _tok;
    elsif _tok = ')' then
      if _expect_operand then raise exception 'invalid_expression' using errcode = '22023'; end if;
      loop
        if cardinality(_ops) = 0 then raise exception 'invalid_expression' using errcode = '22023'; end if;
        _top := _ops[cardinality(_ops)];
        _ops := _ops[1:cardinality(_ops) - 1];
        exit when _top = '(';
        _out := _out || _top;
      end loop;
      if cardinality(_ops) > 0 and _ops[cardinality(_ops)] ~ '^f:' then
        _out := _out || _ops[cardinality(_ops)];
        _ops := _ops[1:cardinality(_ops) - 1];
      end if;
      _expect_operand := false;
    else
      -- operator
      if _expect_operand then
        if _tok = '-' then
          _ops := _ops || 'neg'::text;
          continue;
        elsif _tok = '+' then
          continue;
        else
          raise exception 'invalid_expression' using errcode = '22023';
        end if;
      end if;
      _prec := case _tok when '+' then 1 when '-' then 1 when '*' then 2 when '/' then 2 when '^' then 4 end;
      while cardinality(_ops) > 0 loop
        _top := _ops[cardinality(_ops)];
        _top_prec := case _top when '+' then 1 when '-' then 1 when '*' then 2 when '/' then 2
                               when 'neg' then 3 when '^' then 4 else 0 end;
        -- "^" is right-associative; a pending unary minus binds looser than "^".
        exit when _top_prec = 0
               or _top_prec < _prec
               or (_tok = '^' and _top_prec <= _prec);
        _out := _out || _top;
        _ops := _ops[1:cardinality(_ops) - 1];
      end loop;
      _ops := _ops || _tok;
      _expect_operand := true;
    end if;
  end loop;
  if _expect_operand then raise exception 'invalid_expression' using errcode = '22023'; end if;
  while cardinality(_ops) > 0 loop
    _top := _ops[cardinality(_ops)];
    if _top = '(' or _top ~ '^f:' then raise exception 'invalid_expression' using errcode = '22023'; end if;
    _out := _out || _top;
    _ops := _ops[1:cardinality(_ops) - 1];
  end loop;
  return _out;
end;
$$;

-- Compiles an expression to RPN; raises invalid_expression (22023) on error.
create or replace function private.math_compile(_expr text, _vars text[])
returns text[]
language sql
immutable
set search_path = ''
as $$
  select private.math_to_rpn(private.math_tokenize(_expr, _vars));
$$;

-- Evaluates RPN at one point. Returns null where the expression is undefined
-- (division by zero, ln of a non-positive number, overflow, …).
create or replace function private.math_eval(_rpn text[], _vars text[], _vals double precision[])
returns double precision
language plpgsql
immutable
set search_path = ''
as $$
declare
  _st double precision[] := '{}';
  _tok text;
  _a double precision;
  _b double precision;
  _r double precision;
  _n integer;
begin
  foreach _tok in array _rpn loop
    _n := cardinality(_st);
    if _tok ~ '^n:' then
      _st := _st || substr(_tok, 3)::double precision;
    elsif _tok ~ '^v:' then
      _st := _st || _vals[array_position(_vars, substr(_tok, 3))];
    elsif _tok = 'c:pi' then
      _st := _st || pi();
    elsif _tok = 'c:e' then
      _st := _st || exp(1::double precision);
    elsif _tok = 'neg' or _tok ~ '^f:' then
      _a := _st[_n];
      _r := case _tok
        when 'neg' then -_a
        when 'f:sin' then sin(_a)
        when 'f:cos' then cos(_a)
        when 'f:tan' then case when abs(cos(_a)) < 1e-12 then null else tan(_a) end
        when 'f:asin' then case when _a between -1 and 1 then asin(_a) end
        when 'f:acos' then case when _a between -1 and 1 then acos(_a) end
        when 'f:atan' then atan(_a)
        when 'f:sinh' then case when abs(_a) < 700 then sinh(_a) end
        when 'f:cosh' then case when abs(_a) < 700 then cosh(_a) end
        when 'f:tanh' then tanh(_a)
        when 'f:exp' then case when _a < 700 then exp(_a) end
        when 'f:ln' then case when _a > 0 then ln(_a) end
        when 'f:log' then case when _a > 0 then log(_a) end
        when 'f:sqrt' then case when _a >= 0 then sqrt(_a) end
        when 'f:abs' then abs(_a)
      end;
      if _r is null then return null; end if;
      _st[_n] := _r;
    else
      _b := _st[_n];
      _a := _st[_n - 1];
      _r := case _tok
        when '+' then _a + _b
        when '-' then _a - _b
        when '*' then _a * _b
        when '/' then case when _b = 0 then null else _a / _b end
        when '^' then case
          when _a = 0 and _b < 0 then null
          when _a < 0 and _b <> trunc(_b) then null
          when abs(_a) > 1 and _b * ln(abs(_a)) > 700 then null
          else power(_a, _b) end
      end;
      if _r is null or _r = 'Infinity'::double precision or _r = '-Infinity'::double precision or _r = 'NaN'::double precision then
        return null;
      end if;
      _st := _st[1:_n - 2] || _r;
    end if;
  end loop;
  if cardinality(_st) <> 1 then return null; end if;
  return _st[1];
exception when numeric_value_out_of_range or invalid_argument_for_power_function or division_by_zero then
  return null;
end;
$$;

-- True when both expressions agree (relative 1e-6) at every sample point where
-- the key is defined, with at least four such points.
create or replace function private.math_equivalent(_student text, _key text, _vars text[])
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  _vars_clean text[] := coalesce(nullif(_vars, '{}'), array['x']);
  _rs text[];
  _rk text[];
  _base constant double precision[] := array[-2.3, -1.7, -0.6, 0.35, 0.8, 1.25, 1.9, 2.6, 3.4, 4.7];
  _vals double precision[];
  _i integer;
  _j integer;
  _vs double precision;
  _vk double precision;
  _checked integer := 0;
begin
  if _student is null or trim(_student) = '' or _key is null then
    return false;
  end if;
  begin
    _rs := private.math_compile(_student, _vars_clean);
  exception when others then
    return false;
  end;
  _rk := private.math_compile(_key, _vars_clean);
  for _i in 1 .. cardinality(_base) loop
    _vals := '{}';
    for _j in 1 .. cardinality(_vars_clean) loop
      _vals := _vals || (_base[1 + ((_i + 3 * (_j - 1) - 1) % cardinality(_base))] + 0.13 * (_j - 1));
    end loop;
    _vk := private.math_eval(_rk, _vars_clean, _vals);
    continue when _vk is null;
    _vs := private.math_eval(_rs, _vars_clean, _vals);
    if _vs is null or abs(_vs - _vk) > 1e-6 * greatest(1, abs(_vk)) then
      return false;
    end if;
    _checked := _checked + 1;
  end loop;
  return _checked >= 4;
end;
$$;

-- Lets the question editor check an expression before saving it.
create or replace function public.check_math_expression(_expr text, _vars text[] default array['x'])
returns boolean
language plpgsql
immutable
security definer
set search_path = ''
as $$
begin
  perform private.math_compile(_expr, coalesce(nullif(_vars, '{}'), array['x']));
  return true;
exception when others then
  return false;
end;
$$;
revoke all on function public.check_math_expression(text, text[]) from public;
grant execute on function public.check_math_expression(text, text[]) to authenticated, service_role;

-- Answer keys of math_expression questions must compile; variables are single
-- lowercase letters other than "e".
create or replace function private.validate_expression_key()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from unnest(new.expression_variables) v where v !~ '^[a-df-z]$') then
    raise exception 'invalid_variables' using errcode = '22023';
  end if;
  if new.expression_answer is not null and trim(new.expression_answer) <> '' then
    perform private.math_compile(new.expression_answer, coalesce(nullif(new.expression_variables, '{}'), array['x']));
  end if;
  return new;
end;
$$;
create trigger question_answer_keys_validate_expression before insert or update on public.question_answer_keys
  for each row execute function private.validate_expression_key();

-- -----------------------------------------------------------------------------
-- Grading
-- -----------------------------------------------------------------------------
create or replace function private.normalize_answer(_t text, _case_sensitive boolean)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when _case_sensitive
    then regexp_replace(trim(coalesce(_t, '')), '\s+', ' ', 'g')
    else regexp_replace(trim(public.normalize_search_text(_t)), '\s+', ' ', 'g')
  end;
$$;

create or replace function private.parse_number(_t text)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case when s ~ '^[-+]?([0-9]+\.?[0-9]*|\.[0-9]+)(e[-+]?[0-9]{1,3})?$' then s::numeric end
  from (select replace(replace(translate(lower(trim(coalesce(_t, ''))), '٠١٢٣٤٥٦٧٨٩٫−', '0123456789.-'), ',', '.'), ' ', '') as s) x;
$$;

-- true/false = automatic verdict; null = needs a person (essay, missing key).
create or replace function private.grade_answer(_type public.question_type, _k public.question_answer_keys, _response jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  _chosen uuid[];
  _num numeric;
  _tol numeric;
begin
  if _type = 'essay' then
    return null;
  end if;
  if _k.question_id is null then
    return null;
  end if;
  _response := coalesce(_response, '{}'::jsonb);

  case _type
  when 'single_choice', 'multiple_choice' then
    if cardinality(_k.correct_choice_ids) = 0 then return null; end if;
    select coalesce(array_agg(distinct u order by u), '{}') into _chosen
      from (select private.try_uuid(x) as u
              from jsonb_array_elements_text(case when jsonb_typeof(_response -> 'choice_ids') = 'array'
                                                  then _response -> 'choice_ids' else '[]'::jsonb end) x) s
     where u is not null;
    if _type = 'single_choice' and cardinality(_chosen) <> 1 then return false; end if;
    return _chosen = (select array_agg(distinct c order by c) from unnest(_k.correct_choice_ids) c);
  when 'true_false' then
    if _k.correct_boolean is null then return null; end if;
    return jsonb_typeof(_response -> 'value') = 'boolean' and (_response ->> 'value')::boolean = _k.correct_boolean;
  when 'short_answer' then
    if cardinality(_k.accepted_answers) = 0 then return null; end if;
    if private.normalize_answer(_response ->> 'text', _k.case_sensitive) = '' then return false; end if;
    return exists (
      select 1 from unnest(_k.accepted_answers) a
      where private.normalize_answer(a, _k.case_sensitive) = private.normalize_answer(_response ->> 'text', _k.case_sensitive)
    );
  when 'numeric' then
    if _k.numeric_answer is null then return null; end if;
    _num := private.parse_number(_response ->> 'value');
    if _num is null then return false; end if;
    _tol := case when _k.tolerance_is_relative then _k.numeric_tolerance * abs(_k.numeric_answer) else _k.numeric_tolerance end;
    return abs(_num - _k.numeric_answer) <= _tol;
  when 'math_expression' then
    if _k.expression_answer is null or trim(_k.expression_answer) = '' then return null; end if;
    return private.math_equivalent(_response ->> 'text', _k.expression_answer, _k.expression_variables);
  else
    return null;
  end case;
end;
$$;

-- Recomputes an attempt's score; marks it graded (and grants rewards) when
-- every answer has a grade.
create or replace function private.refresh_attempt_score(_attempt_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _a public.exam_attempts%rowtype;
  _e public.exams%rowtype;
  _score numeric;
  _max numeric;
  _pending boolean;
begin
  select * into _a from public.exam_attempts where id = _attempt_id;
  if not found or _a.status = 'in_progress' then return; end if;
  select * into _e from public.exams where id = _a.exam_id;

  select coalesce(sum(eq.points), 0) into _max
    from public.exam_questions eq where eq.id = any (_a.question_order);
  select coalesce(sum(g.points_awarded), 0) into _score
    from public.attempt_answers aa join public.answer_grades g on g.attempt_answer_id = aa.id
   where aa.attempt_id = _attempt_id;
  select exists (
    select 1 from public.attempt_answers aa
    where aa.attempt_id = _attempt_id
      and not exists (select 1 from public.answer_grades g where g.attempt_answer_id = aa.id)
  ) into _pending;

  update public.exam_attempts
     set score = _score,
         max_score = _max,
         needs_manual_grading = _pending,
         status = case when _pending then 'submitted'::public.attempt_status else 'graded'::public.attempt_status end,
         graded_at = case when _pending then null else coalesce(graded_at, now()) end
   where id = _attempt_id;

  if not _pending and _e.passing_score is not null and _max > 0 and _score * 100 / _max >= _e.passing_score then
    if private.award_points(_a.student_id, 30, 'exam_passed', _e.id) then
      perform private.evaluate_achievements(_a.student_id);
    end if;
  end if;
end;
$$;

-- Closes an open attempt: stores an empty answer for unanswered questions,
-- grades everything automatic and computes the score.
create or replace function private.finalize_attempt(_attempt_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _a public.exam_attempts%rowtype;
  _row record;
  _verdict boolean;
begin
  select * into _a from public.exam_attempts where id = _attempt_id and status = 'in_progress' for update;
  if not found then return; end if;

  insert into public.attempt_answers (attempt_id, exam_id, exam_question_id, response)
  select _a.id, _a.exam_id, eq.id, '{}'::jsonb
    from public.exam_questions eq
   where eq.id = any (_a.question_order)
  on conflict (attempt_id, exam_question_id) do nothing;

  for _row in
    select aa.id as answer_id, aa.response, eq.points, q.type, k as key
      from public.attempt_answers aa
      join public.exam_questions eq on eq.id = aa.exam_question_id
      join public.questions q on q.id = eq.question_id
      left join public.question_answer_keys k on k.question_id = q.id
     where aa.attempt_id = _a.id
  loop
    _verdict := private.grade_answer(_row.type, _row.key, _row.response);
    -- An empty essay needs nobody's time: it scores zero.
    if _verdict is null and _row.type = 'essay' and trim(coalesce(_row.response ->> 'text', '')) = '' then
      _verdict := false;
    end if;
    if _verdict is not null then
      insert into public.answer_grades (attempt_answer_id, is_correct, points_awarded, auto_graded)
      values (_row.answer_id, _verdict, case when _verdict then _row.points else 0 end, true)
      on conflict (attempt_answer_id) do update
        set is_correct = excluded.is_correct, points_awarded = excluded.points_awarded,
            auto_graded = true, graded_by = null, graded_at = now();
    end if;
  end loop;

  update public.exam_attempts
     set status = 'submitted',
         submitted_at = case when deadline_at is not null and now() > deadline_at then deadline_at else now() end
   where id = _a.id;

  perform private.bump_activity(_a.student_id, 'exams_submitted', 1);
  perform private.award_points(_a.student_id, 5, 'exam_submitted', _a.exam_id);
  perform private.refresh_attempt_score(_a.id);
end;
$$;

-- Closes open attempts whose time is over (deadline or exam closing + 30 s).
create or replace function private.close_expired_attempts(_exam_id uuid, _student_id uuid default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  _id uuid;
  _n integer := 0;
begin
  for _id in
    select a.id from public.exam_attempts a join public.exams e on e.id = a.exam_id
     where a.status = 'in_progress'
       and (_exam_id is null or a.exam_id = _exam_id)
       and (_student_id is null or a.student_id = _student_id)
       and ((a.deadline_at is not null and now() > a.deadline_at + interval '30 seconds')
            or (e.closes_at is not null and now() > e.closes_at + interval '30 seconds'))
  loop
    perform private.finalize_attempt(_id);
    _n := _n + 1;
  end loop;
  return _n;
end;
$$;

-- -----------------------------------------------------------------------------
-- Student API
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
  _id uuid;
  _used integer;
  _order uuid[];
begin
  if _uid is null or not exists (select 1 from public.profiles where id = _uid and status = 'active') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select * into _e from public.exams where id = _exam_id;
  if not found or not public.can_take_exam(_exam_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  perform private.close_expired_attempts(_exam_id, _uid);

  select id into _id from public.exam_attempts
   where exam_id = _exam_id and student_id = _uid and status = 'in_progress';
  if found then return _id; end if;

  if (_e.opens_at is not null and now() < _e.opens_at) or (_e.closes_at is not null and now() >= _e.closes_at) then
    raise exception 'exam_not_open';
  end if;

  select count(*) into _used from public.exam_attempts where exam_id = _exam_id and student_id = _uid;
  if _e.max_attempts is not null and _used >= _e.max_attempts then
    raise exception 'no_attempts_left';
  end if;

  select array_agg(eq.id order by case when _e.shuffle_questions then random() end, eq.sort_order, eq.id)
    into _order
    from public.exam_questions eq where eq.exam_id = _exam_id;
  if _order is null then
    raise exception 'exam_empty';
  end if;

  begin
    insert into public.exam_attempts (exam_id, student_id, attempt_number, deadline_at, question_order)
    values (
      _exam_id, _uid, _used + 1,
      least(now() + make_interval(mins => _e.duration_minutes), _e.closes_at),
      _order
    )
    returning id into _id;
  exception when unique_violation then
    -- A second tab started the same attempt at the same moment.
    select id into _id from public.exam_attempts
     where exam_id = _exam_id and student_id = _uid and status = 'in_progress';
    if _id is null then raise; end if;
  end;
  return _id;
end;
$$;

-- The question paper of an open attempt: no answer keys, choices shuffled per
-- attempt when the exam asks for it, saved answers included.
create or replace function public.get_attempt_paper(_attempt_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := (select auth.uid());
  _a public.exam_attempts%rowtype;
  _e public.exams%rowtype;
  _questions jsonb;
begin
  select * into _a from public.exam_attempts where id = _attempt_id and student_id = _uid;
  if not found then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if _a.status = 'in_progress' then
    perform private.close_expired_attempts(_a.exam_id, _uid);
    select * into _a from public.exam_attempts where id = _attempt_id;
  end if;
  select * into _e from public.exams where id = _a.exam_id;

  if _a.status = 'in_progress' then
    select coalesce(jsonb_agg(jsonb_build_object(
             'exam_question_id', eq.id,
             'position', o.pos,
             'type', q.type,
             'prompt', q.prompt,
             'points', eq.points,
             'unit', k.unit,
             'variables', case when q.type = 'math_expression' then to_jsonb(coalesce(k.expression_variables, array['x'])) end,
             'choices', case when q.type in ('single_choice', 'multiple_choice') then (
                 select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'label', c.label)
                          order by case when _e.shuffle_choices then md5(_a.choice_seed::text || c.id::text) end,
                                   c.sort_order, c.id), '[]'::jsonb)
                   from public.question_choices c where c.question_id = q.id) end,
             'response', aa.response
           ) order by o.pos), '[]'::jsonb)
      into _questions
      from unnest(_a.question_order) with ordinality as o(id, pos)
      join public.exam_questions eq on eq.id = o.id
      join public.questions q on q.id = eq.question_id
      left join public.question_answer_keys k on k.question_id = q.id
      left join public.attempt_answers aa on aa.attempt_id = _a.id and aa.exam_question_id = eq.id;
  end if;

  return jsonb_build_object(
    'attempt', jsonb_build_object(
      'id', _a.id, 'exam_id', _a.exam_id, 'status', _a.status, 'attempt_number', _a.attempt_number,
      'started_at', _a.started_at, 'deadline_at', _a.deadline_at, 'server_now', now()),
    'exam', jsonb_build_object(
      'id', _e.id, 'title', _e.title, 'kind', _e.kind, 'course_id', _e.course_id,
      'duration_minutes', _e.duration_minutes, 'total_points', _e.total_points),
    'questions', coalesce(_questions, '[]'::jsonb)
  );
end;
$$;

-- Autosave of one answer. Only the expected fields are kept.
create or replace function public.save_attempt_answer(_attempt_id uuid, _exam_question_id uuid, _response jsonb)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  _a public.exam_attempts%rowtype;
  _clean jsonb := '{}'::jsonb;
begin
  if not public.attempt_is_open(_attempt_id) then
    raise exception 'attempt_closed';
  end if;
  select * into _a from public.exam_attempts where id = _attempt_id;
  if not (_exam_question_id = any (_a.question_order)) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  _response := coalesce(_response, '{}'::jsonb);
  if jsonb_typeof(_response) <> 'object' then
    raise exception 'invalid_response' using errcode = '22023';
  end if;
  if jsonb_typeof(_response -> 'choice_ids') = 'array' then
    _clean := _clean || jsonb_build_object('choice_ids', (
      select coalesce(jsonb_agg(distinct x), '[]'::jsonb)
        from (select x from jsonb_array_elements_text(_response -> 'choice_ids') x
               where private.try_uuid(x) is not null limit 30) s));
  end if;
  if jsonb_typeof(_response -> 'value') = 'boolean' then
    _clean := _clean || jsonb_build_object('value', _response -> 'value');
  elsif jsonb_typeof(_response -> 'value') in ('string', 'number') then
    _clean := _clean || jsonb_build_object('value', left(_response ->> 'value', 60));
  end if;
  if jsonb_typeof(_response -> 'text') = 'string' then
    if char_length(_response ->> 'text') > 10000 then
      raise exception 'answer_too_long' using errcode = '22023';
    end if;
    _clean := _clean || jsonb_build_object('text', _response ->> 'text');
  end if;

  insert into public.attempt_answers (attempt_id, exam_id, exam_question_id, response)
  values (_attempt_id, _a.exam_id, _exam_question_id, _clean)
  on conflict (attempt_id, exam_question_id) do update set response = excluded.response;
  return now();
end;
$$;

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

-- Review of a finished attempt for its student (corrections only once the
-- exam's review rule allows) or for the exam's managers (everything, with the
-- answer ids used for manual grading).
create or replace function public.get_attempt_review(_attempt_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  _uid uuid := (select auth.uid());
  _a public.exam_attempts%rowtype;
  _e public.exams%rowtype;
  _manager boolean;
  _released boolean;
  _questions jsonb;
  _student_name text;
begin
  select * into _a from public.exam_attempts where id = _attempt_id;
  if not found then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  _manager := public.can_manage_exam(_a.exam_id);
  if not _manager and _a.student_id is distinct from _uid then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if _a.status = 'in_progress' then
    perform private.close_expired_attempts(_a.exam_id, _a.student_id);
    select * into _a from public.exam_attempts where id = _attempt_id;
    if _a.status = 'in_progress' then
      raise exception 'attempt_in_progress';
    end if;
  end if;
  select * into _e from public.exams where id = _a.exam_id;
  _released := _manager or public.attempt_review_released(_a.id);
  select full_name into _student_name from public.profiles where id = _a.student_id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'position', o.pos,
           'exam_question_id', eq.id,
           'answer_id', case when _manager then aa.id end,
           'type', q.type,
           'prompt', q.prompt,
           'points', eq.points,
           'unit', k.unit,
           'response', coalesce(aa.response, '{}'::jsonb),
           'choices', case when q.type in ('single_choice', 'multiple_choice') then (
               select coalesce(jsonb_agg(jsonb_build_object(
                        'id', c.id, 'label', c.label,
                        'is_correct', case when _released then c.id = any (coalesce(k.correct_choice_ids, '{}')) end)
                        order by c.sort_order, c.id), '[]'::jsonb)
                 from public.question_choices c where c.question_id = q.id) end,
           'grade', case when _released and g.attempt_answer_id is not null then jsonb_build_object(
               'is_correct', g.is_correct, 'points_awarded', g.points_awarded,
               'auto_graded', g.auto_graded, 'feedback', g.feedback) end,
           'needs_grading', aa.id is not null and g.attempt_answer_id is null,
           'correction', case when _released and k.question_id is not null then jsonb_build_object(
               'correct_boolean', k.correct_boolean,
               'accepted_answers', to_jsonb(k.accepted_answers),
               'numeric_answer', k.numeric_answer,
               'numeric_tolerance', k.numeric_tolerance,
               'tolerance_is_relative', k.tolerance_is_relative,
               'expression_answer', k.expression_answer,
               'explanation', k.explanation) end
         ) order by o.pos), '[]'::jsonb)
    into _questions
    from unnest(_a.question_order) with ordinality as o(id, pos)
    join public.exam_questions eq on eq.id = o.id
    join public.questions q on q.id = eq.question_id
    left join public.question_answer_keys k on k.question_id = q.id
    left join public.attempt_answers aa on aa.attempt_id = _a.id and aa.exam_question_id = eq.id
    left join public.answer_grades g on g.attempt_answer_id = aa.id;

  return jsonb_build_object(
    'released', _released,
    'is_manager', _manager,
    'attempt', jsonb_build_object(
      'id', _a.id, 'status', _a.status, 'attempt_number', _a.attempt_number,
      'student_id', _a.student_id, 'student_name', _student_name,
      'started_at', _a.started_at, 'submitted_at', _a.submitted_at,
      'score', case when _released then _a.score end,
      'max_score', _a.max_score,
      'needs_manual_grading', _a.needs_manual_grading),
    'exam', jsonb_build_object(
      'id', _e.id, 'title', _e.title, 'course_id', _e.course_id, 'kind', _e.kind,
      'review_mode', _e.review_mode, 'closes_at', _e.closes_at,
      'results_published_at', _e.results_published_at, 'passing_score', _e.passing_score),
    'questions', _questions
  );
end;
$$;

-- -----------------------------------------------------------------------------
-- Teacher API
-- -----------------------------------------------------------------------------

-- Grades (or re-grades) one answer by hand.
create or replace function public.grade_attempt_answer(_attempt_answer_id uuid, _points numeric, _feedback text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _aa public.attempt_answers%rowtype;
  _status public.attempt_status;
  _max numeric;
begin
  select * into _aa from public.attempt_answers where id = _attempt_answer_id;
  if not found or not public.can_manage_exam(_aa.exam_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  select status into _status from public.exam_attempts where id = _aa.attempt_id;
  if _status = 'in_progress' then
    raise exception 'attempt_in_progress';
  end if;
  select points into _max from public.exam_questions where id = _aa.exam_question_id;
  if _points is null or _points < 0 or _points > _max then
    raise exception 'invalid_points' using errcode = '22023';
  end if;

  insert into public.answer_grades (attempt_answer_id, is_correct, points_awarded, auto_graded, feedback, graded_by)
  values (_attempt_answer_id,
          case when _points = _max then true when _points = 0 then false end,
          _points, false, left(nullif(trim(_feedback), ''), 5000), (select auth.uid()))
  on conflict (attempt_answer_id) do update
    set is_correct = excluded.is_correct, points_awarded = excluded.points_awarded, auto_graded = false,
        feedback = excluded.feedback, graded_by = excluded.graded_by, graded_at = now();

  perform private.refresh_attempt_score(_aa.attempt_id);
end;
$$;

-- Attempts of an exam (closes expired ones first) for its managers.
create or replace function public.get_exam_results(_exam_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.can_manage_exam(_exam_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  perform private.close_expired_attempts(_exam_id);
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', a.id, 'student_id', a.student_id, 'student_name', p.full_name,
             'attempt_number', a.attempt_number, 'status', a.status,
             'started_at', a.started_at, 'submitted_at', a.submitted_at,
             'score', a.score, 'max_score', a.max_score,
             'needs_manual_grading', a.needs_manual_grading
           ) order by a.started_at desc), '[]'::jsonb)
      from public.exam_attempts a
      join public.profiles p on p.id = a.student_id
     where a.exam_id = _exam_id
  );
end;
$$;

-- Publishes results of a "manual" review exam and notifies its students.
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
  perform private.close_expired_attempts(_exam_id);
  update public.exams set results_published_at = now() where id = _exam_id returning * into _e;
  insert into public.notifications (user_id, kind, title, link, data)
  select distinct a.student_id, 'exam_results',
         left('نتائج الاختبار متاحة: ' || _e.title, 200),
         '/dashboard/student/attempts/' || (
           select a2.id::text from public.exam_attempts a2
            where a2.exam_id = _exam_id and a2.student_id = a.student_id and a2.status <> 'in_progress'
            order by a2.attempt_number desc limit 1),
         jsonb_build_object('exam_id', _exam_id)
    from public.exam_attempts a
   where a.exam_id = _exam_id and a.status <> 'in_progress';
  get diagnostics _n = row_count;
  perform private.write_audit('publish_results', 'exams', _exam_id::text, '{}'::jsonb);
  return _n;
end;
$$;

-- Exam questions in the given order. _ids must list exactly the exam's questions.
create or replace function public.reorder_exam_questions(_exam_id uuid, _ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _n integer := coalesce(array_length(_ids, 1), 0);
begin
  if not public.can_manage_exam(_exam_id) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if (select count(distinct u.id) from unnest(_ids) as u(id)) <> _n
     or (select count(*) from public.exam_questions q where q.exam_id = _exam_id) <> _n
     or exists (select 1 from unnest(_ids) as u(id)
                where not exists (select 1 from public.exam_questions q where q.id = u.id and q.exam_id = _exam_id)) then
    raise exception 'The list does not match the questions of this exam' using errcode = '22023';
  end if;
  update public.exam_questions q
     set sort_order = u.ord - 1
    from unnest(_ids) with ordinality as u(id, ord)
   where q.id = u.id and q.sort_order is distinct from (u.ord - 1)::smallint;
end;
$$;

revoke all on function public.start_exam_attempt(uuid) from public, anon;
revoke all on function public.get_attempt_paper(uuid) from public, anon;
revoke all on function public.save_attempt_answer(uuid, uuid, jsonb) from public, anon;
revoke all on function public.submit_exam_attempt(uuid) from public, anon;
revoke all on function public.get_attempt_review(uuid) from public, anon;
revoke all on function public.grade_attempt_answer(uuid, numeric, text) from public, anon;
revoke all on function public.get_exam_results(uuid) from public, anon;
revoke all on function public.publish_exam_results(uuid) from public, anon;
revoke all on function public.reorder_exam_questions(uuid, uuid[]) from public, anon;
grant execute on function public.start_exam_attempt(uuid) to authenticated, service_role;
grant execute on function public.get_attempt_paper(uuid) to authenticated, service_role;
grant execute on function public.save_attempt_answer(uuid, uuid, jsonb) to authenticated, service_role;
grant execute on function public.submit_exam_attempt(uuid) to authenticated, service_role;
grant execute on function public.get_attempt_review(uuid) to authenticated, service_role;
grant execute on function public.grade_attempt_answer(uuid, numeric, text) to authenticated, service_role;
grant execute on function public.get_exam_results(uuid) to authenticated, service_role;
grant execute on function public.publish_exam_results(uuid) to authenticated, service_role;
grant execute on function public.reorder_exam_questions(uuid, uuid[]) to authenticated, service_role;

revoke all on function private.math_tokenize(text, text[]) from public, anon, authenticated;
revoke all on function private.math_to_rpn(text[]) from public, anon, authenticated;
revoke all on function private.math_compile(text, text[]) from public, anon, authenticated;
revoke all on function private.math_eval(text[], text[], double precision[]) from public, anon, authenticated;
revoke all on function private.math_equivalent(text, text, text[]) from public, anon, authenticated;
revoke all on function private.grade_answer(public.question_type, public.question_answer_keys, jsonb) from public, anon, authenticated;
revoke all on function private.refresh_attempt_score(uuid) from public, anon, authenticated;
revoke all on function private.finalize_attempt(uuid) from public, anon, authenticated;
revoke all on function private.close_expired_attempts(uuid, uuid) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- Guards
-- -----------------------------------------------------------------------------

-- Stand-alone exams and exercises (not inside a reviewed course) need a
-- reviewer to publish while review is required.
create or replace function private.guard_standalone_publication()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'published'
     and (tg_op = 'INSERT' or old.status is distinct from 'published' or old.course_id is distinct from new.course_id)
     and new.course_id is null
     and (select auth.uid()) is not null
     and private.review_required()
     and not (public.has_permission('courses.review') or public.has_permission('exams.manage_all')) then
    raise exception 'Publishing requires approval by a content manager' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger exams_guard_standalone before insert or update on public.exams
  for each row execute function private.guard_standalone_publication();
create trigger exercises_guard_standalone before insert or update on public.exercises
  for each row execute function private.guard_standalone_publication();

-- Once students have attempts, the question list and points are frozen.
create or replace function private.guard_exam_questions_locked()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  _exam uuid := coalesce(new.exam_id, old.exam_id);
begin
  if tg_op = 'UPDATE' and new.points = old.points and new.question_id = old.question_id and new.exam_id = old.exam_id then
    return new; -- reordering / sections are harmless
  end if;
  -- When the exam itself is being deleted the cascade must go through.
  if exists (select 1 from public.exam_attempts where exam_id = _exam)
     and exists (select 1 from public.exams where id = _exam) then
    raise exception 'exam_locked';
  end if;
  return coalesce(new, old);
end;
$$;
create trigger exam_questions_guard_locked before insert or update or delete on public.exam_questions
  for each row execute function private.guard_exam_questions_locked();

-- -----------------------------------------------------------------------------
-- Question editor: saves a question, its choices and its answer key in one
-- transaction. Runs with the caller's rights (RLS decides). Existing choices
-- keep their ids, so answers already given still point at the right choice.
-- -----------------------------------------------------------------------------
create or replace function public.save_question(_id uuid, _data jsonb)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  _qid uuid;
  _type public.question_type := (_data ->> 'type')::public.question_type;
  _choice jsonb;
  _cid uuid;
  _keep uuid[] := '{}';
  _correct uuid[] := '{}';
  _i integer := 0;
  _k jsonb := coalesce(_data -> 'key', '{}'::jsonb);
  _tags text[] := coalesce((select array_agg(t) from jsonb_array_elements_text(coalesce(_data -> 'tags', '[]'::jsonb)) t), '{}');
begin
  if _id is null then
    insert into public.questions (subject_id, level_id, chapter_id, type, prompt, default_points, difficulty, is_shared, tags)
    values ((_data ->> 'subject_id')::uuid, (_data ->> 'level_id')::uuid, (_data ->> 'chapter_id')::uuid, _type,
            _data ->> 'prompt', coalesce((_data ->> 'default_points')::numeric, 1),
            coalesce((_data ->> 'difficulty')::public.difficulty_level, 'medium'),
            coalesce((_data ->> 'is_shared')::boolean, false), _tags)
    returning id into _qid;
  else
    update public.questions
       set subject_id = (_data ->> 'subject_id')::uuid, level_id = (_data ->> 'level_id')::uuid,
           chapter_id = (_data ->> 'chapter_id')::uuid, type = _type, prompt = _data ->> 'prompt',
           default_points = coalesce((_data ->> 'default_points')::numeric, 1),
           difficulty = coalesce((_data ->> 'difficulty')::public.difficulty_level, 'medium'),
           is_shared = coalesce((_data ->> 'is_shared')::boolean, false), tags = _tags
     where id = _id
    returning id into _qid;
    if _qid is null then
      raise exception 'Not allowed' using errcode = '42501';
    end if;
  end if;

  if _type in ('single_choice', 'multiple_choice') then
    for _choice in select * from jsonb_array_elements(coalesce(_data -> 'choices', '[]'::jsonb)) loop
      _cid := private.try_uuid(_choice ->> 'id');
      if _cid is not null then
        update public.question_choices set label = _choice ->> 'label', sort_order = _i
         where id = _cid and question_id = _qid
        returning id into _cid;
      end if;
      if _cid is null then
        insert into public.question_choices (question_id, label, sort_order)
        values (_qid, _choice ->> 'label', _i)
        returning id into _cid;
      end if;
      _keep := _keep || _cid;
      if coalesce((_choice ->> 'correct')::boolean, false) then
        _correct := _correct || _cid;
      end if;
      _i := _i + 1;
    end loop;
  end if;

  insert into public.question_answer_keys as k (
    question_id, correct_choice_ids, correct_boolean, accepted_answers, case_sensitive, numeric_answer,
    numeric_tolerance, tolerance_is_relative, unit, expression_answer, expression_variables, explanation)
  values (
    _qid, _correct,
    case when _type = 'true_false' then (_k ->> 'correct_boolean')::boolean end,
    case when _type = 'short_answer'
         then coalesce((select array_agg(a) from jsonb_array_elements_text(coalesce(_k -> 'accepted_answers', '[]'::jsonb)) a), '{}')
         else '{}' end,
    coalesce((_k ->> 'case_sensitive')::boolean, false),
    case when _type = 'numeric' then (_k ->> 'numeric_answer')::numeric end,
    case when _type = 'numeric' then coalesce((_k ->> 'numeric_tolerance')::numeric, 0) else 0 end,
    coalesce((_k ->> 'tolerance_is_relative')::boolean, false),
    case when _type = 'numeric' then nullif(trim(_k ->> 'unit'), '') end,
    case when _type = 'math_expression' then nullif(trim(_k ->> 'expression_answer'), '') end,
    case when _type = 'math_expression'
         then coalesce((select array_agg(v) from jsonb_array_elements_text(coalesce(_k -> 'expression_variables', '["x"]'::jsonb)) v), array['x'])
         else array['x'] end,
    nullif(trim(_k ->> 'explanation'), ''))
  on conflict (question_id) do update set
    correct_choice_ids = excluded.correct_choice_ids, correct_boolean = excluded.correct_boolean,
    accepted_answers = excluded.accepted_answers, case_sensitive = excluded.case_sensitive,
    numeric_answer = excluded.numeric_answer, numeric_tolerance = excluded.numeric_tolerance,
    tolerance_is_relative = excluded.tolerance_is_relative, unit = excluded.unit,
    expression_answer = excluded.expression_answer, expression_variables = excluded.expression_variables,
    explanation = excluded.explanation;

  delete from public.question_choices where question_id = _qid and not (id = any (_keep));
  return _qid;
end;
$$;
revoke all on function public.save_question(uuid, jsonb) from public, anon;
grant execute on function public.save_question(uuid, jsonb) to authenticated, service_role;
