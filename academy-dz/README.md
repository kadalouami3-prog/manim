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
| 5 | Question bank, exercises with worked solutions, exam engine, grading | ✅ done |
| 6 | Video, progress, gamification, notifications | next (database ready) |
| 7 | Subscriptions & payments (manual transfer, Chargily: CIB / Edahabia) | planned (database ready) |
| 8 | Analytics, hardening, performance | planned |
| 9 | Production deployment & guides | planned |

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
- Teacher question bank with 7 question types (single/multiple choice,
  true/false, short answer, numeric with margin of error and unit, math
  expression checked for equivalence, written answer), protected figures,
  LaTeX everywhere, sharing between teachers.
- Exercises with hints and a step-by-step solution shown always, after the
  student's own attempt, or when the teacher releases it; "solved / need
  help" tracking with points and per-exercise statistics for the teacher.
- Exams and quizzes: opening/closing times (Algiers time), timer, number of
  attempts, shuffled questions and options, automatic saving while answering,
  automatic submission when time runs out, grading in the database (answer
  keys never reach the browser), manual grading of written answers with
  feedback, regrading after a key fix, corrections shown immediately, after
  closing or when the teacher publishes results (scores stay hidden until
  then), notifications and points.
- Profile page: personal details, wilaya, level/stream, leaderboard privacy,
  interface language.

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
└─ docs/                   ARCHITECTURE.md, SETUP.md, GUIDES.md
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

## Deploying

See **[docs/SETUP.md](docs/SETUP.md)** — written to be followed from a phone browser.

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — design, database, security model, roadmap
- [docs/SETUP.md](docs/SETUP.md) — Supabase, Vercel, GitHub configuration step by step
- [docs/GUIDES.md](docs/GUIDES.md) — guides for administrators, teachers and students
