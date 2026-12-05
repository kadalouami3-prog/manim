# ACADEMY DZ — Architecture

## 1. Principles

1. **The database is the security boundary.** Every table has Row Level
   Security; every privilege is granted explicitly (per table, often per
   column). The web app is never the only check: a direct call to the
   Supabase API with a stolen browser key can do exactly what the UI allows,
   nothing more.
2. **Critical transitions are database functions.** Grading, payment
   verification, subscription activation, teacher approval, enrolment,
   moderation: each is one atomic, audited Postgres function that re-checks
   permissions. The UI calls them; it never assembles the result itself.
3. **No fake data.** Statistics are live `COUNT`s, plans and curriculum come
   from tables, payments are only "paid" after a staff member or the payment
   gateway confirms them. Educational content is created by teachers.
4. **Phone first, Arabic first.** RTL by default, logical CSS properties,
   16 px inputs (no iOS zoom), bottom navigation on phones, KaTeX forced LTR
   and horizontally scrollable.

## 2. System overview

```mermaid
flowchart LR
  B[Browser / phone] -- HTTPS --> V[Vercel: Next.js]
  B -- "Auth (sign-in, sign-up, reset)\npublishable key" --> SA[Supabase Auth]
  V -- "user JWT (cookies)\nRLS applies" --> PG[(Postgres + RLS)]
  V -- "secret key, server only\n(staff tasks, webhooks)" --> PG
  SA --> PG
  V --> ST[Supabase Storage]
  SA -- e-mails --> M[SMTP provider]
  GH[GitHub Actions] -- "migrations (manual)" --> PG
  GH -- "CI: lint, types, unit,\nDB security, e2e" --> GH
```

* **Proxy** (`src/proxy.ts`, Next.js 16's renamed middleware) refreshes the
  Supabase session cookie, picks the locale and redirects signed-out users
  away from `/dashboard` *optimistically*. Pages re-verify on the server.
* **Server Components** read data as the signed-in user (`lib/supabase/server.ts`),
  so RLS filters every query.
* **Public, cacheable data** (curriculum, plans, public settings, wilayas) is
  read with a cookie-less anonymous client inside `'use cache'` functions
  (`lib/data/public.ts`), so the landing page is static and fast.
* **Server Actions** validate input with Zod, call the database as the user,
  and return error codes that the client translates. Next.js checks the
  `Origin` header of every Server Action (CSRF protection).
* **Authentication calls** (sign-in, sign-up, reset) run in the browser
  against Supabase Auth so its per-IP rate limits apply to each visitor
  instead of to Vercel's shared IPs. The session is stored in cookies and
  verified by the server (`getClaims`) on every request.
* E-mail links point to `/auth/confirm`, which verifies the one-time token on
  the server (`verifyOtp`) and sets the session — links work across devices.

## 3. Roles and permissions

Roles live in `user_roles` (a user can hold several). Permissions are
codes mapped to roles in `role_permissions`; `super_admin` implicitly holds
all of them. Suspended accounts lose every role-based privilege immediately
(`has_role` / `has_permission` require `profiles.status = 'active'`).

| Permission | Super admin | Content manager | Teacher | Student |
|---|:-:|:-:|:-:|:-:|
| users.view | ✓ | ✓ | | |
| users.manage, teachers.approve, settings.manage, audit.view | ✓ | | | |
| curriculum.manage, courses.manage_all, courses.review, content.moderate, exams.manage_all | ✓ | ✓ | | |
| analytics.view | ✓ | ✓ | | |
| payments.view, payments.verify, billing.manage, announcements.platform | ✓ | | | |
| courses.create, live.create | ✓ | | ✓ | |

Ownership rules (a teacher manages *their* courses, a student sees *their*
attempts, payments and messages) are written directly in the RLS policies.

Dashboard areas: `/dashboard/admin`, `/dashboard/content`,
`/dashboard/teacher`, `/dashboard/student`; `/dashboard` redirects to the
first area the user may open. A teacher whose application is pending has
no role yet and lands on `/dashboard/application`.

## 4. Database

63 tables in `public`, 11 migrations in `supabase/migrations/`.

| Domain | Tables |
|---|---|
| Identity & access | profiles, user_roles, permissions, role_permissions, audit_logs, platform_settings, wilayas |
| Curriculum | levels, streams, level_streams, subjects, level_subjects, chapters, chapter_streams |
| People | student_profiles, teacher_profiles, teacher_subjects, teacher_applications |
| Courses & content | courses, course_streams, course_sections, lessons, lesson_contents, resources, exam_papers, enrollments, review_requests |
| Assessment | questions, question_choices, question_answer_keys, exercises, exercise_solutions, exercise_progress, exams, exam_sections, exam_questions, exam_attempts, attempt_answers, answer_grades |
| Progress & gamification | lesson_progress, daily_activity, points_ledger, achievements, user_achievements, challenges, challenge_completions |
| Subscriptions & payments | subscription_plans, subscriptions, payments, discount_codes, discount_redemptions, invoices, payment_events |
| Communication & live | notifications, announcements, conversations, conversation_participants, messages, comments, content_reports, live_sessions, live_session_links, live_attendance |

```mermaid
erDiagram
  profiles ||--o{ user_roles : has
  profiles ||--o| student_profiles : "is student"
  profiles ||--o| teacher_profiles : "is teacher"
  profiles ||--o{ teacher_applications : submits
  levels ||--o{ level_streams : offers
  streams ||--o{ level_streams : ""
  subjects ||--o{ chapters : contains
  levels ||--o{ chapters : ""
  teacher_profiles ||--o{ courses : teaches
  courses ||--o{ course_sections : ""
  course_sections ||--o{ lessons : ""
  lessons ||--o| lesson_contents : "protected body/video"
  courses ||--o{ enrollments : ""
  profiles ||--o{ enrollments : ""
  exams ||--o{ exam_sections : ""
  exam_sections ||--o{ exam_questions : ""
  questions ||--o{ exam_questions : ""
  questions ||--o| question_answer_keys : "never readable by students"
  exams ||--o{ exam_attempts : ""
  exam_attempts ||--o{ attempt_answers : ""
  attempt_answers ||--o| answer_grades : ""
  subscription_plans ||--o{ subscriptions : ""
  payments ||--o| subscriptions : activates
  payments ||--o| invoices : ""
  profiles ||--o{ payments : pays
```

Key safeguards (all covered by `tests/db`):

* Answer keys, question bodies and other students' attempts are unreachable
  for students; attempts and grades are written only by functions.
* Exam engine (`20261204101300_exam_engine.sql`): `start_exam_attempt`
  (window, attempt limit, timer, per-attempt question order),
  `get_attempt_paper` (no answer keys), `save_attempt_answer` (autosave, only
  while open, 30 s grace), `submit_exam_attempt`, automatic closing of expired
  attempts, `get_attempt_review` (corrections only once the exam's review rule
  allows), `grade_attempt_answer`, `publish_exam_results`. Every automatic type
  is graded in SQL; math expressions by a safe evaluator (tokenizer → RPN, no
  dynamic SQL) comparing values at sample points. Teachers cannot publish
  stand-alone exams/exercises without review, and an exam's question list is
  frozen once students have attempts.
* Engagement (`20261204101400_engagement.sql`): `save_video_progress` is the
  only way to write watched time; it caps each report by the real time since
  the previous one and completes a lesson after 90% of its duration.
  Achievements and challenges are re-evaluated by a trigger on
  `daily_activity` (every lesson, exercise, exam and point counts); each award
  is recorded before its points so nested evaluations never double-award or
  double-notify. `get_my_achievements` / `get_my_challenges` feed the student
  pages; `get_leaderboard` applies the privacy choice (name, pseudonym,
  hidden).
* Billing (`20261204101500_billing.sql`): a receipt is attached only once
  the file is in storage; an online checkout can no longer be cancelled by
  the payer and a provider's "paid" always wins (a late failure report never
  undoes it); `grant_subscription` / `revoke_subscription` for cash payments
  and corrections (`billing.manage`); `billing_stats` for the payments page.
  Chargily: the server creates the checkout with the secret key, stores the
  checkout id with the service role, and `/api/webhooks/chargily` verifies
  the HMAC-SHA256 signature of the raw body before logging the event in
  `payment_events` and calling `confirm_provider_payment`. The return to the
  site proves nothing by itself.
* Paid lesson content (`lesson_contents`) is readable only with an active
  enrolment or a subscription that covers the course's level.
* `verify_payment` (staff) and `confirm_provider_payment` (webhook, server
  only) are idempotent; amounts are re-computed in SQL, mismatches rejected.
* Sign-up cannot grant roles; teacher sign-up only creates an application.
  "Registration closed" is enforced by a deferred trigger on `auth.users`.
* Rate limits (messages, comments, payment requests) are enforced in SQL.
* Storage buckets: public avatars/covers; private resources, question images,
  exam papers and payment receipts with folder-based policies; receipts are
  immutable.
* Arabic search: diacritics/tatweel stripped and letter variants unified
  (`normalize_search_text`) + trigram indexes.
* Analytics (`20261204101600_analytics.sql`): `platform_analytics(_days)`
  (needs `analytics.view`; revenue, payments and plans only with
  `payments.view`, otherwise null), `teacher_analytics(_days)` (the caller's
  own courses) and `course_lesson_funnel(_course_id)` (`can_manage_course`
  or `analytics.view`). Ranges are 7, 30 or 90 days ending today in Algeria
  time; 90 days is grouped by week. Every figure is a count over real rows,
  compared with the previous period of the same length.
* Hardening (`20261204101700_hardening.sql`): functions in `private` are
  executable only by their owner, except the five that RLS policies evaluate
  as the user (`try_uuid`, `object_owner_id`, `can_report_comment`,
  `can_report_message`, `is_message_reported`). A per-schema `alter default
  privileges … revoke` cannot remove PostgreSQL's global EXECUTE-to-PUBLIC,
  so each new private function must revoke it itself; `tests/db/hardening.test.ts`
  fails otherwise. `private.rate_limits` has RLS with no policy.
* Indexes (`20261204101800_performance_indexes.sql`) on foreign keys used by
  pages or by cascading deletes; the others are audit columns on small
  tables or already led by another index.

## 5. Front end

* Design language: the Algerian school notebook (كراس) — ink-blue primary
  `#2547b8`, flag green for success, margin red `#d21034` as accent, squared
  paper and red margin rule as motifs. Fonts: Noto Kufi Arabic (headings),
  IBM Plex Sans Arabic (text). Dark mode follows the device setting.
* Components: small in-house kit on Radix primitives (dialog, dropdown,
  direction provider) + Tailwind; native `<select>` on purpose (best on phones).
* Every page has loading (Suspense skeletons), empty and error states; a
  localized 404 and error boundary exist for each language.
* Security headers: CSP (`frame-ancestors 'none'`, Supabase-only
  `connect-src`), HSTS in production, `nosniff`, `X-Frame-Options`, strict
  referrer and permissions policies.
* Teacher-authored content: Markdown + LaTeX rendered by `react-markdown`
  with `remark-math`/`rehype-katex`; raw HTML is skipped, images are not
  rendered, dangerous link protocols are stripped and KaTeX runs with
  `trust: false`. Videos are stored as *provider + id* only and embedded
  through privacy-friendly URLs we build ourselves (youtube-nocookie,
  Vimeo `dnt`, Bunny Stream); the CSP only allows those frame origins.
  The lesson player talks to them through their postMessage protocols
  (YouTube iframe API, Vimeo player API, player.js) without loading any SDK,
  and only accepts messages from the player's own origin and window.
* Files: browsers upload straight to private storage buckets whose policies
  call `can_manage_course`; downloads go through `/api/resources/:id`, which
  re-checks access under RLS and redirects to a 60-second signed URL.
* Caching: the published catalogue and course pages are cached with
  `use cache` (anonymous client, tags `courses` and `course:<id>`), and every
  authoring or review action calls `updateTag`. Per-user data (enrolment,
  progress, access, locked content) is always read live under RLS.

* Performance: content pages ship no Supabase client (the header only reads
  whether a session cookie exists); budgets of initial JavaScript per page
  (gzip) are enforced by `tests/e2e/quality.spec.ts`: 250 KB for content
  pages, 360 KB for the sign-in forms (measured at phase 8: 215 / 320 KB).
* Accessibility: axe (WCAG 2.1 A + AA) runs on public pages in light and dark
  mode and on every role's dashboard; charts have a text alternative per bar
  and a table view; nothing relies on colour alone.

## 6. Operations

* **Guards in CI** (`.github/workflows/academy-dz.yml`): lint, types, unit
  tests (including source security rules), migration bundle in sync,
  database security tests (feature tests + schema-wide guards), build,
  client-bundle secret scan, end-to-end tests on desktop, phone and tablet
  (accessibility, budgets, overflow), then the restore drill.
* **Backups** (`docs/BACKUPS.md`): `scripts/backup.sh` dumps the rows of
  `public` and `private` plus `auth.users`/`auth.identities` (pg_dump
  `--data-only`), counts rows from the dump, copies Storage objects through
  the API, and encrypts the archive with gpg (AES-256, passphrase from a
  secret) because artifacts of a public repository are readable by others.
  `scripts/restore.sh` requires a target at the same or a newer migration,
  replaces all rows in one transaction with triggers off, then compares
  every table's count with the backup. The nightly workflow keeps 30 days;
  the restore workflow targets a separate test project by default.
* **Migrations** are applied by the manual "deploy database migrations"
  workflow or, on an empty project, by pasting `supabase/setup/all-migrations.sql`.
  `scripts/bundle-migrations.sh` also writes `src/lib/generated/schema-version.ts`
  (newest migration and count), so a deployment knows which schema it expects.
* **Configuration check** (`src/lib/env-check.ts`, no imports): classifies
  each setting as ok / missing / warning / error by shape only (never echoing
  a value). `next.config.ts` runs it in the production build phase and stops
  the build on errors (a secret in a `NEXT_PUBLIC_` variable, a malformed
  address, or — on Vercel production — missing Supabase settings);
  `src/instrumentation.ts` logs the report when a server starts.
* **Platform status** (`/dashboard/admin/system`): the configuration report,
  `public.system_status()` (super admin only, SECURITY DEFINER; migration
  history, server version, size, buckets, counts and setting flags, no
  personal data) compared with the expected schema version, and a launch
  checklist. The admin overview shows an alert when something blocks the
  platform.
* **Health and smoke test**: `/api/health` (dynamic, `no-store`) answers 200
  `ok` or 503 `degraded` with only database/configuration states, the commit
  and the expected schema. `tests/smoke` (`playwright.smoke.config.ts`) runs
  read-only checks against `SMOKE_URL` — in CI against the local build, and
  in `academy-dz-smoke.yml` after each successful Vercel production
  deployment (`deployment_status`) or on demand.
* **Install and share metadata**: `app/manifest.ts` (standalone, RTL, start
  at `/dashboard`), icons and the link-preview image generated from the logo
  by `scripts/generate-brand-assets.mjs`, `app/robots.ts` (private areas
  disallowed) and `app/sitemap.ts` (static pages with language alternates
  and published courses, cached for an hour).

## 7. Roadmap

| Phase | Deliverables |
|---|---|
| 3 ✅ | Users & roles admin (search, suspend, grant roles), curriculum & chapters editor, platform settings UI, audit log viewer |
| 4 ✅ | Course builder (sections, lessons, LaTeX editor with live preview, resources upload, review workflow), public catalogue & search |
| 5 ✅ | Question bank (all question types), exercises with step-by-step solutions, exam engine (timer, autosave, randomization, server grading, manual grading, corrections release) |
| 6 ✅ | Video player (YouTube/Vimeo/Bunny, resume, watched time), progress tracking, achievements, weekly challenges, leaderboard, notifications |
| 6b | Messaging, course comments and live classes (database ready: `communication_live` migration) |
| 7 ✅ | Plans admin, checkout (bank transfer + receipt upload, Chargily CIB/Edahabia), payment verification queue, invoices, discount codes |
| 8 ✅ | Analytics dashboards with charts, security hardening and guards, performance budget, accessibility audit, backups & restore drill |
| 9 ✅ | Platform status page, health endpoint, configuration check, post-deployment smoke test, install manifest and icons, sitemap, Arabic launch/role/maintenance guides (v1.0.0) |
