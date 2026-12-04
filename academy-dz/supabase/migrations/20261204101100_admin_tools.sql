-- =============================================================================
-- Administration tools: role management in one audited, atomic call.
-- =============================================================================

-- Grants or revokes a role. Granting "teacher" also creates the public teacher
-- profile (clients cannot insert it themselves); granting "student" creates the
-- student profile. Role changes are audited by the user_roles triggers and the
-- super-admin guard (only a super admin touches super_admin, never the last one).
create or replace function public.admin_set_role(_user_id uuid, _role public.app_role, _grant boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  _name text;
begin
  if not public.has_permission('users.manage') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles where id = _user_id) then
    raise exception 'User not found' using errcode = 'P0002';
  end if;
  if _user_id = (select auth.uid()) and _role = 'super_admin' and not _grant then
    raise exception 'You cannot remove your own super admin role' using errcode = '42501';
  end if;

  if _grant then
    insert into public.user_roles (user_id, role) values (_user_id, _role) on conflict do nothing;
    if _role = 'teacher' then
      select coalesce(nullif(trim(full_name), ''), 'Teacher') into _name from public.profiles where id = _user_id;
      if char_length(_name) < 2 then
        _name := 'Teacher';
      end if;
      insert into public.teacher_profiles (user_id, display_name) values (_user_id, left(_name, 120))
      on conflict (user_id) do nothing;
    elsif _role = 'student' then
      insert into public.student_profiles (user_id) values (_user_id) on conflict (user_id) do nothing;
    end if;
  else
    delete from public.user_roles where user_id = _user_id and role = _role;
  end if;
end;
$$;
revoke execute on function public.admin_set_role(uuid, public.app_role, boolean) from public, anon;
grant execute on function public.admin_set_role(uuid, public.app_role, boolean) to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Curriculum editing safeguards
-- -----------------------------------------------------------------------------

-- A chapter that lessons, questions, exercises or exams point to cannot be
-- deleted (those links would silently become empty): hide it instead.
create or replace function private.guard_chapter_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.lessons where chapter_id = old.id)
     or exists (select 1 from public.questions where chapter_id = old.id)
     or exists (select 1 from public.exercises where chapter_id = old.id)
     or exists (select 1 from public.exams where chapter_id = old.id) then
    raise exception 'Chapter is in use' using errcode = '23503';
  end if;
  return old;
end;
$$;

create trigger chapters_guard_delete
  before delete on public.chapters
  for each row execute function private.guard_chapter_delete();

-- Reorders every chapter of one level and subject in one atomic call.
-- _ids must list exactly the chapters of that level and subject.
create or replace function public.reorder_chapters(_level_id uuid, _subject_id uuid, _ids uuid[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_permission('curriculum.manage') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if (select count(distinct u.id) from unnest(_ids) as u(id)) <> coalesce(array_length(_ids, 1), 0)
     or (select count(*) from public.chapters c where c.level_id = _level_id and c.subject_id = _subject_id)
        <> coalesce(array_length(_ids, 1), 0)
     or exists (
       select 1 from unnest(_ids) as u(id)
       where not exists (
         select 1 from public.chapters c
         where c.id = u.id and c.level_id = _level_id and c.subject_id = _subject_id
       )
     ) then
    raise exception 'The list does not match the chapters of this subject' using errcode = '22023';
  end if;
  update public.chapters c
     set sort_order = u.ord - 1
    from unnest(_ids) with ordinality as u(id, ord)
   where c.id = u.id and c.sort_order is distinct from (u.ord - 1)::smallint;
end;
$$;

revoke all on function public.reorder_chapters(uuid, uuid, uuid[]) from public, anon;
grant execute on function public.reorder_chapters(uuid, uuid, uuid[]) to authenticated, service_role;
