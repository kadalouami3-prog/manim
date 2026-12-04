-- =============================================================================
-- ACADEMY DZ — Migration 01: Foundation
-- Extensions, private schema, enumerated types and shared utility functions.
-- =============================================================================

create extension if not exists pg_trgm with schema extensions;

-- Internal objects that must never be reachable through the public Data API.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to postgres, service_role;
-- Functions created in `private` are not executable by anyone unless granted.
alter default privileges in schema private revoke execute on functions from public;

-- -----------------------------------------------------------------------------
-- Enumerated types
-- -----------------------------------------------------------------------------
create type public.app_role as enum ('super_admin', 'content_manager', 'teacher', 'student');
create type public.account_status as enum ('active', 'suspended');
create type public.education_cycle as enum ('middle', 'secondary');
create type public.exam_track as enum ('none', 'bem', 'bac');
create type public.content_status as enum ('draft', 'pending_review', 'published', 'archived');
create type public.course_access as enum ('free', 'premium');
create type public.video_provider as enum ('youtube', 'vimeo', 'bunny', 'external');
create type public.resource_kind as enum ('pdf', 'image', 'document', 'link');
create type public.difficulty_level as enum ('easy', 'medium', 'hard');
create type public.question_type as enum (
  'single_choice', 'multiple_choice', 'true_false', 'short_answer',
  'numeric', 'math_expression', 'essay'
);
create type public.exam_kind as enum ('quiz', 'exam', 'practice', 'mock_exam');
create type public.review_mode as enum ('immediate', 'after_close', 'manual');
create type public.attempt_status as enum ('in_progress', 'submitted', 'graded');
create type public.solution_visibility as enum ('always', 'after_attempt', 'on_release');
create type public.enrollment_status as enum ('active', 'cancelled', 'expired');
create type public.enrollment_source as enum ('free', 'subscription', 'purchase', 'admin');
create type public.progress_status as enum ('in_progress', 'completed');
create type public.exercise_progress_status as enum ('attempted', 'solved', 'needs_help');
create type public.subscription_status as enum ('pending', 'active', 'expired', 'cancelled');
create type public.billing_interval as enum ('month', 'quarter', 'year');
create type public.payment_status as enum (
  'pending', 'awaiting_verification', 'paid', 'failed', 'cancelled', 'refunded'
);
create type public.payment_method as enum ('bank_transfer', 'cib', 'edahabia');
create type public.payment_provider as enum ('manual', 'chargily');
create type public.payment_purpose as enum ('subscription', 'course');
create type public.discount_type as enum ('percent', 'fixed');
create type public.application_status as enum ('pending', 'approved', 'rejected');
create type public.comment_status as enum ('visible', 'hidden', 'deleted');
create type public.report_status as enum ('open', 'resolved', 'dismissed');
create type public.live_provider as enum ('google_meet', 'zoom', 'other');
create type public.live_status as enum ('scheduled', 'live', 'ended', 'cancelled');
create type public.announcement_scope as enum ('platform', 'course', 'level');
create type public.leaderboard_visibility as enum ('public', 'anonymous', 'hidden');
create type public.paper_type as enum ('bem', 'bac', 'term_test', 'other');

-- -----------------------------------------------------------------------------
-- Utility functions
-- -----------------------------------------------------------------------------

-- Keeps updated_at current on every UPDATE.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Normalises Arabic (and Latin) text for search: lower-case, removes tashkeel
-- and tatweel, unifies alef/ya/ta-marbuta/hamza variants.
create or replace function public.normalize_search_text(input text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select translate(
    regexp_replace(lower(coalesce(input, '')), '[ً-ٰٟـ]', '', 'g'),
    'أإآٱىةؤئ',
    'اااايهوي'
  );
$$;

-- Joins a text array for use inside generated columns (array_to_string is
-- only STABLE for anyarray; for text[] it is safe to treat as immutable).
create or replace function public.text_array_to_string(input text[])
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select coalesce(array_to_string(input, ' '), '');
$$;

-- Builds a weighted search document. Uses the 'simple' configuration on
-- normalised text so that Arabic, French and English all work predictably.
create or replace function public.build_search_vector(a text, b text default null, c text default null)
returns tsvector
language sql
immutable
parallel safe
set search_path = ''
as $$
  select
    setweight(to_tsvector('simple'::regconfig, public.normalize_search_text(a)), 'A') ||
    setweight(to_tsvector('simple'::regconfig, public.normalize_search_text(b)), 'B') ||
    setweight(to_tsvector('simple'::regconfig, public.normalize_search_text(left(c, 4000))), 'C');
$$;

-- Safe text -> uuid cast (returns null instead of raising). Used by storage
-- policies where folder names come from user-supplied object paths.
create or replace function private.try_uuid(input text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return input::uuid;
exception when others then
  return null;
end;
$$;
grant execute on function private.try_uuid(text) to anon, authenticated;
grant usage on schema private to anon, authenticated;
-- Note: usage on the schema only allows calling explicitly granted functions;
-- no table in `private` is granted to anon/authenticated.
