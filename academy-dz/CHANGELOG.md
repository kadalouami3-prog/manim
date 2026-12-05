# Changelog

All notable changes to ACADEMY DZ. Dates are when each phase was completed.

## 1.0.0 — 2026-12-05 · Phase 9: launch readiness

### Added
- **Platform status** page for the super administrator (`/dashboard/admin/system`):
  deployment settings checked by name and state (never by value), database
  migration level compared with the deployed code, storage buckets, a launch
  checklist computed from real data, monitoring links. The admin overview warns
  when something blocks the platform.
- `public.system_status()` — super-admin-only database summary (counts, no personal data).
- Public **health check** `/api/health` (200 `ok` / 503 `degraded`, no settings revealed).
- **Configuration check** at build time (stops a build when a secret sits in a
  `NEXT_PUBLIC_` variable, an address is malformed, or Supabase settings are
  missing on the production deployment) and at server start (logged).
- Read-only **smoke test** (`npm run test:smoke`): in CI, after every successful
  Vercel production deployment, and on demand from GitHub Actions.
- Android **install manifest** and icons (including a maskable icon), apple-touch
  icon, link-preview image for WhatsApp/Facebook/X, `robots.txt`, `sitemap.xml`
  with published courses.
- **Arabic guides** (`docs/ar/`): launch step by step (including a custom domain),
  launch checklist, one guide per role, maintenance and troubleshooting, key rotation.

### Fixed
- Clearing the support e-mail or the transfer instructions in the platform
  settings failed with an error; an empty field now means "not set".

## Phase 8 — Analytics, hardening, performance, backups
- Analytics for the super admin and content managers (7/30/90 days, change from
  the previous period, charts with table views, levels, wilayas, top courses,
  revenue for the super admin only) and for teachers (own courses, lesson funnel).
- Security hardening: internal database functions closed to API roles, RLS on
  internal tables, schema-wide guards in CI, client-bundle secret scan,
  server-only module rules.
- Performance indexes, JavaScript budgets per page, axe WCAG 2.1 AA audit of
  public pages and dashboards.
- Encrypted nightly backups (data, accounts, uploaded files), restore workflow,
  restore drill in CI.

## Phase 7 — Subscriptions and payments
- Plans and discount codes, checkout with prices computed in the database,
  transfer payments with receipt upload and a verification queue, CIB/Edahabia
  card payments through Chargily (signed, idempotent webhook), invoices, course
  purchase, manual grants.

## Phase 6 — Video, progress and engagement
- Video resume and watched time, automatic lesson completion, achievements,
  weekly challenges, leaderboard with privacy choice, notifications.

## Phase 5 — Assessment
- Question bank (7 types, LaTeX, sharing), exercises with step-by-step
  solutions, exam engine (timer, attempts, window, shuffling, autosave, server
  grading including equivalent expressions), manual grading, results release.

## Phase 4 — Courses
- Course builder (sections, lessons, Markdown + LaTeX editor, videos, protected
  attachments, cover), review workflow, public catalogue with Arabic search,
  lesson viewer with progress.

## Phase 3 — Administration
- Users and roles management, suspension, curriculum chapters editor, platform
  settings, audit log.

## Phase 2 — Identity and authentication
- Visual identity, Arabic-first RTL design, landing page, sign-up/sign-in flows,
  password reset, role dashboards, phone/tablet/desktop layouts.

## Phase 1 — Foundations
- Next.js scaffold, database schema with Row Level Security everywhere, local
  Supabase stack, database security tests, architecture documentation.
