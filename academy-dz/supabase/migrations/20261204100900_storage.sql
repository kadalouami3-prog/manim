-- =============================================================================
-- ACADEMY DZ — Migration 10: Storage buckets and object policies
-- Object paths always start with an owning id folder:
--   avatars/{user_id}/…            course-covers/{course_id}/…
--   course-resources/{course_id}/… question-images/{author_id}/…
--   exam-papers/{uploader_id}/…    payment-receipts/{user_id}/…
-- Videos are NOT stored here: they are hosted by a video provider.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('avatars',          'avatars',          true,  2097152,   array['image/jpeg', 'image/png', 'image/webp']),
  ('course-covers',    'course-covers',    true,  5242880,   array['image/jpeg', 'image/png', 'image/webp']),
  ('course-resources', 'course-resources', false, 104857600, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp',
      'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation']),
  ('question-images',  'question-images',  false, 5242880,   array['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml']),
  ('exam-papers',      'exam-papers',      false, 52428800,  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']),
  ('payment-receipts', 'payment-receipts', false, 10485760,  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Helper: first folder of an object path as uuid (null if not a uuid).
create or replace function private.object_owner_id(_name text)
returns uuid
language sql
immutable
set search_path = ''
as $$
  select private.try_uuid(split_part(_name, '/', 1));
$$;
grant execute on function private.object_owner_id(text) to anon, authenticated, service_role;

-- avatars ------------------------------------------------------------------------
create policy "avatars_read" on storage.objects for select to anon, authenticated
  using (bucket_id = 'avatars');
create policy "avatars_insert_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and private.object_owner_id(name) = (select auth.uid()));
create policy "avatars_update_own" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and private.object_owner_id(name) = (select auth.uid()))
  with check (bucket_id = 'avatars' and private.object_owner_id(name) = (select auth.uid()));
create policy "avatars_delete_own" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and private.object_owner_id(name) = (select auth.uid()));

-- course covers (public images) ----------------------------------------------------
create policy "course_covers_read" on storage.objects for select to anon, authenticated
  using (bucket_id = 'course-covers');
create policy "course_covers_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'course-covers' and public.can_manage_course(private.object_owner_id(name)));
create policy "course_covers_update" on storage.objects for update to authenticated
  using (bucket_id = 'course-covers' and public.can_manage_course(private.object_owner_id(name)))
  with check (bucket_id = 'course-covers' and public.can_manage_course(private.object_owner_id(name)));
create policy "course_covers_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'course-covers' and public.can_manage_course(private.object_owner_id(name)));

-- course resources (protected files) ------------------------------------------------
create policy "course_resources_read" on storage.objects for select to anon, authenticated
  using (
    bucket_id = 'course-resources'
    and (
      public.can_manage_course(private.object_owner_id(name))
      or exists (
        select 1 from public.resources r
        join public.courses c on c.id = r.course_id
        where r.storage_path = storage.objects.name
          and r.course_id = private.object_owner_id(storage.objects.name)
          and ((r.is_free_preview and c.status = 'published') or public.can_access_course(r.course_id))
      )
    )
  );
create policy "course_resources_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'course-resources' and public.can_manage_course(private.object_owner_id(name)));
create policy "course_resources_update" on storage.objects for update to authenticated
  using (bucket_id = 'course-resources' and public.can_manage_course(private.object_owner_id(name)))
  with check (bucket_id = 'course-resources' and public.can_manage_course(private.object_owner_id(name)));
create policy "course_resources_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'course-resources' and public.can_manage_course(private.object_owner_id(name)));

-- question images (authors and exam managers; students get short-lived signed
-- URLs from server code while taking an exam) -----------------------------------
create policy "question_images_read" on storage.objects for select to authenticated
  using (bucket_id = 'question-images'
         and (private.object_owner_id(name) = (select auth.uid()) or public.has_permission('exams.manage_all')));
create policy "question_images_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'question-images' and private.object_owner_id(name) = (select auth.uid())
              and (public.has_permission('courses.create') or public.has_permission('exams.manage_all')));
create policy "question_images_update" on storage.objects for update to authenticated
  using (bucket_id = 'question-images' and private.object_owner_id(name) = (select auth.uid()))
  with check (bucket_id = 'question-images' and private.object_owner_id(name) = (select auth.uid()));
create policy "question_images_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'question-images'
         and (private.object_owner_id(name) = (select auth.uid()) or public.has_permission('exams.manage_all')));

-- exam papers archive -------------------------------------------------------------
create policy "exam_papers_read" on storage.objects for select to anon, authenticated
  using (
    bucket_id = 'exam-papers'
    and (
      private.object_owner_id(name) = (select auth.uid())
      or public.has_permission('courses.manage_all')
      or exists (
        select 1 from public.exam_papers p
        where (p.paper_path = storage.objects.name or p.correction_path = storage.objects.name)
          and p.status = 'published'
          and (p.access_type = 'free' or public.has_active_subscription(p.level_id))
      )
    )
  );
create policy "exam_papers_insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'exam-papers' and private.object_owner_id(name) = (select auth.uid())
              and (public.has_permission('courses.create') or public.has_permission('courses.manage_all')));
create policy "exam_papers_delete" on storage.objects for delete to authenticated
  using (bucket_id = 'exam-papers'
         and (private.object_owner_id(name) = (select auth.uid()) or public.has_permission('courses.manage_all')));

-- payment receipts (immutable evidence once uploaded) -----------------------------
create policy "payment_receipts_read" on storage.objects for select to authenticated
  using (bucket_id = 'payment-receipts'
         and (private.object_owner_id(name) = (select auth.uid()) or public.has_permission('payments.view')));
create policy "payment_receipts_insert_own" on storage.objects for insert to authenticated
  with check (bucket_id = 'payment-receipts' and private.object_owner_id(name) = (select auth.uid()));
