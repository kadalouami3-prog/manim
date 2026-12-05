-- =============================================================================
-- ACADEMY DZ — Migration 19: Indexes for foreign keys on read or delete paths
-- Phase 8 performance audit. PostgreSQL does not index referencing columns by
-- itself: without these, the pages below scan whole tables, and deleting a
-- course, lesson, message or account scans every referencing table.
-- Foreign keys left without an index are audit columns (created_by,
-- granted_by, reviewed_by…) on small tables, or are already led by another
-- index (lesson_progress.lesson_id, resources.lesson_id, courses by level).
-- Partial indexes skip the rows where the optional column is empty.
-- =============================================================================

-- Lesson page: exercises attached to a lesson; SET NULL when a lesson is deleted.
create index if not exists exercises_lesson_id_idx on public.exercises (lesson_id) where lesson_id is not null;
-- Course outline grouped by section; SET NULL when a section is deleted.
create index if not exists lessons_section_id_idx on public.lessons (section_id) where section_id is not null;
create index if not exists exam_questions_section_id_idx on public.exam_questions (section_id) where section_id is not null;

-- Moderation: report policies look reports up by message or comment; cascades.
create index if not exists content_reports_message_id_idx on public.content_reports (message_id) where message_id is not null;
create index if not exists content_reports_comment_id_idx on public.content_reports (comment_id) where comment_id is not null;

-- Account deletion cascades through what the person wrote.
create index if not exists comments_author_id_idx on public.comments (author_id);
create index if not exists messages_sender_id_idx on public.messages (sender_id);
-- "My challenges": completions of the signed-in student.
create index if not exists challenge_completions_user_id_idx on public.challenge_completions (user_id);

-- Course pages and course deletion (live sessions cascade, conversations SET NULL,
-- payments RESTRICT: the check must not scan all payments).
create index if not exists live_sessions_course_id_idx on public.live_sessions (course_id) where course_id is not null;
create index if not exists conversations_course_id_idx on public.conversations (course_id) where course_id is not null;
create index if not exists payments_course_id_idx on public.payments (course_id) where course_id is not null;
create index if not exists payments_plan_id_idx on public.payments (plan_id) where plan_id is not null;

-- Payment detail page: provider events of one payment.
create index if not exists payment_events_payment_id_idx on public.payment_events (payment_id) where payment_id is not null;
