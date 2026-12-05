# ACADEMY DZ

Algerian learning platform for **mathematics and physics**, from 1st year
middle school (1AM) to the BAC (3AS, all streams), with BEM and BAC
preparation. Arabic first (right-to-left), French and English ready,
designed for phones first.

| | |
|---|---|
| Frontend | Next.js 16 (App Router, React 19, TypeScript), Tailwind CSS 4, Radix UI |
| Backend | Supabase: PostgreSQL with Row Level Security, Auth, Storage |
| i18n | next-intl (`ar` default, `fr`, `en`) |
| Mathematics | KaTeX, rendered on the server |
| Tests | Vitest (unit + database security), Playwright (end-to-end, phone/tablet/desktop) |
| Hosting | Vercel (app) + Supabase (database) + GitHub Actions (CI, migrations) |

## Status

| Phase | Scope | State |
|---|---|---|
| 1 | Architecture, database schema (63 tables, RLS everywhere), security tests | ✅ done |
| 2 | Visual identity, landing page, navigation, authentication, responsive dashboards | ✅ done |
| 3 | Admin: users & roles management, curriculum editor, platform settings, audit log | ✅ done |
| 4 | Course builder, review workflow, catalogue & search, lesson viewer with progress | ✅ done |
| 5 | Question bank, exercises, exam engine, grading | ✅ done |
| 6 | Video, progress, gamification, notifications | ✅ done |
| 7 | Subscriptions & payments (manual transfer, Chargily: CIB / Edahabia) | ✅ done |
| 8 | Analytics, security hardening, performance & accessibility, backups | ✅ done |
| 9 | Launch readiness: platform status, health check, smoke test, install icons, Arabic guides | ✅ done (v1.0.0) |

## What works today

- Landing page with the real curriculum structure and subscription plans read
  from the database (no invented numbers).
- Sign-up as **student** (level + stream) or **teacher** (creates an
  application reviewed by the administration), e-mail confirmation, login,
  logout, password reset by e-mail, suspended-account handling.
- Role-based dashboards: student, teacher, content manager, super admin, each
  protected on the server **and** in the database.
- Super admin: live statistics, latest sign-ups, teacher application review
  (approve / reject with a note), user search with role grant/revoke and
  suspension, platform settings, audit log viewer.
- Content manager: curriculum editor (chapters per level, subject and stream,
  ordering, visibility; chapters used by content cannot be deleted) and the
  course review queue (preview, approve, or send back with a note).
- Teacher: course builder (sections, lessons, Markdown + LaTeX editor with
  live preview, YouTube/Vimeo/Bunny videos, protected file attachments,
  cover image), submission for review, archive.
- Student & visitors: public course catalogue with accent-insensitive Arabic
  search and level/subject filters, course pages, enrolment, lesson viewer
  (free previews, locked premium content enforced by the database), lesson
  completion with points, "My courses" with progress.
- Question bank (7 question types, LaTeX, shared questions), course exercises
  with step-by-step solutions (shown always, after an attempt, or on
  release), and exams: timer, attempt limits, opening window, shuffling,
  autosave, server grading (including equivalent math expressions), manual
  grading of essays, results released immediately / after closing / on
  publication with notifications, "My results" for students.
- Lesson videos resume where the student stopped; watched time is recorded
  (capped by real time in the database) and a lesson with a duration
  completes itself after 90% is watched.
- Gamification: achievements with progress, weekly challenges created by the
  administrator and counted automatically, a leaderboard (week / month / all
  time, per level) that honours each student's privacy choice, a 7-day
  activity chart and "continue where you left off" on the student dashboard.
- Notifications: header bell with the unread count, notification centre
  (open, mark all as read, delete).
- Subscriptions & payments: plans and discount codes managed by the
  administrator, checkout with prices computed in the database, payment by
  transfer (CCP / BaridiMob / bank) with receipt upload and a verification
  queue, or by CIB / Edahabia card through Chargily (signed webhook,
  idempotent, amount checked), automatic activation, printable invoices,
  premium course purchase, manual grants for cash payments.
- Profile page: personal details, wilaya, level/stream, leaderboard privacy,
  interface language.
- Analytics: platform figures for the super admin and content managers (new
  accounts, active learners, enrolments, lessons, exams, average score,
  revenue for the super admin only) over 7 / 30 / 90 days with the change
  from the previous period, daily or weekly charts with a table view,
  students by level and wilaya, top courses, payment methods and plans;
  teachers see their own courses and a lesson-by-lesson progress view.
  Everything is computed live in the database; access is checked there too.
- Security guards that fail CI: RLS on every table, safe SECURITY DEFINER
  functions, no anonymous writes, internal functions closed, no secret in
  browser files (`npm run check:bundle`), server-only modules kept out of
  client code.
- Performance and accessibility checks in CI: JavaScript budget per page and
  an axe (WCAG 2.1 AA) audit of public pages (light and dark) and dashboards.
- Encrypted nightly backups (data + uploaded files) with a restore workflow
  and a restore drill run in CI — see [docs/BACKUPS.md](docs/BACKUPS.md).
- Launch readiness: a **platform status** page for the super admin
  (deployment settings checked by name, never by value; database migration
  level against the deployed code; storage buckets; a launch checklist from
  real data), a public `/api/health` for uptime monitors, a configuration
  check that stops a build when a secret sits in a `NEXT_PUBLIC_` variable,
  a read-only **smoke test** run after every production deployment (or by
  hand from GitHub), Android install manifest and icons, link-preview image,
  `robots.txt` and `sitemap.xml`.

Not built yet (database tables exist, no screens): messaging, lesson
comments and live classes.

## Project layout

```
academy-dz/
├─ src/
│  ├─ app/[locale]/        pages (marketing, auth, dashboard), one tree per language
│  ├─ app/auth/confirm/    e-mail link verification (server)
│  ├─ components/          UI kit, layout, landing, dashboard, math (KaTeX)
│  ├─ features/            server actions + validation per domain
│  ├─ lib/                 Supabase clients, session/roles, cached public data
│  ├─ messages/            ar.json / fr.json / en.json
│  └─ proxy.ts             session refresh, locale routing, optimistic redirects
├─ supabase/
│  ├─ migrations/          the database (schema, RLS, functions, storage)
│  ├─ templates/           Arabic e-mail templates
│  └─ local/               Docker stack for local development & CI
├─ tests/unit | db | e2e   unit, database security, browser tests
├─ tests/smoke/            read-only checks against a deployed site
└─ docs/                   ARCHITECTURE.md, SETUP.md, GUIDES.md, BACKUPS.md, ar/ (Arabic guides)
```

## Local development (computer with Docker)

```bash
cd academy-dz
npm install
npm run db:up            # local Supabase (Postgres, Auth, Storage, Mailpit) + migrations
cp .env.example .env.local   # or use the local values printed by db:up
npm run dev              # http://localhost:3000 — e-mails arrive at http://127.0.0.1:54324
```

| Command | What it does |
|---|---|
| `npm run lint` / `npm run typecheck` | code quality |
| `npm test` | unit tests |
| `npm run test:db` | database security tests (needs `db:up`) |
| `npm run build && npm run test:e2e` | browser tests on desktop, phone and tablet |
| `npm run db:reset` | wipe and recreate the local database |
| `npm run check:bundle` | after a build: fail if a secret reached browser files |
| `bash scripts/backup-drill.sh` | backup → wipe → restore → verify, on the local stack |
| `npm run test:smoke` | read-only smoke test (local build, or `SMOKE_URL=https://…`) |
| `node scripts/generate-brand-assets.mjs` | regenerate icons and the link-preview image from the logo |

## Deploying

See **[docs/ar/launch.md](docs/ar/launch.md)** (Arabic) or
**[docs/SETUP.md](docs/SETUP.md)** (English) — written to be followed from a
phone browser — then the [launch checklist](docs/ar/checklist.md).

## Documentation

- **[docs/ar/](docs/ar/README.md) — الأدلة بالعربية:** الإطلاق، قائمة الإطلاق، دليل لكل دور، الصيانة وحل المشاكل

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — design, database, security model, roadmap
- [docs/SETUP.md](docs/SETUP.md) — Supabase, Vercel, GitHub configuration step by step
- [docs/GUIDES.md](docs/GUIDES.md) — guides for administrators, teachers and students
- [docs/BACKUPS.md](docs/BACKUPS.md) — nightly encrypted backups, restore test, disaster recovery
- [CHANGELOG.md](CHANGELOG.md) — what each phase delivered
