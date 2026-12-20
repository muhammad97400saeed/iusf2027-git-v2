# IUSF 2027 — Architecture

## 1. Overview

```
 Browser (EN / AR)                      Vercel (Node.js)                                Supabase
┌───────────────────┐   HTML/RSC   ┌──────────────────────────────┐                  ┌──────────────────────────┐
│ Public pages      │◀────────────▶│ Next.js 16 App Router        │     Prisma,      │ PostgreSQL               │
│ Submission forms  │              │  • Server Components (pages) │  as anon / user  │  • tables + constraints  │
│ Admin dashboard   │  Server      │  • Server Actions (forms)    │  / service role  │  • Row Level Security    │
│                   │  Actions ───▶│  • Route handlers (export,   │─────────────────▶│  • SQL functions         │
└───────────────────┘              │    auth callbacks)           │                  │                          │
                                   │                              │   supabase-js    │ Auth (admins; optional   │
                                   │  • proxy.ts (locale, session)│─────────────────▶│       student accounts)  │
                                   └──────────────────────────────┘                  │ Storage (public-media)   │
                                                                                     └──────────────────────────┘
```

- **No secrets reach the browser.** Client components never talk to Supabase directly; all reads and writes go through Server Components, Server Actions and Route Handlers.
- **Prisma reads and writes every table**; supabase-js is used only for Auth and Storage. Each Prisma query runs in its own transaction, which first switches to one of three PostgreSQL roles (`src/lib/db/index.ts`). RLS therefore applies to Prisma exactly as it does to the Supabase Data API.
- **Three trust levels**
  1. *anon* (`dbAsAnon()`) — public pages read published content (RLS filters unpublished rows).
  2. *authenticated* (`dbAsUser(id)`) — admins (and, if enabled, students) act under their own user id, as verified by Supabase Auth, so **RLS and the permission checks inside the SQL functions** decide what they can read or change. Signed-in users cannot read submission tables directly at all.
  3. *service role* (`dbAsService()`) — used only on the server for `submit_abstract`, `submit_project`, `track_submission`, `check_rate_limit` (none executable by browsers) and the first-Super-Admin setup page. The Supabase service-role *key* is used only to create auth accounts, after the caller was verified to hold `users.manage` (or the setup token).

## 2. Technology

| Layer | Choice |
|---|---|
| Framework | Next.js 16.5 (App Router, Server Actions, `proxy.ts`), React 19, TypeScript (strict) |
| Styling | Tailwind CSS 4 with a small token set in `src/app/globals.css` |
| Fonts | Readex Pro (Latin + Arabic, variable), Playfair Display 700 for English section headings, Newsreader italic / Noto Naskh Arabic for the tagline — self-hosted via Fontsource (no Google Fonts requests) |
| Data | Supabase PostgreSQL through Prisma 7 (`@prisma/client` + `@prisma/adapter-pg`); Supabase Auth and Storage through `@supabase/ssr` + `@supabase/supabase-js` |
| Validation | Shared rules in `src/lib/validation/` (zod + custom), re-checked in PostgreSQL |
| Export | CSV (UTF-8 BOM, formula-injection safe) and Excel via write-excel-file (`toXlsx` in `src/lib/export.ts`) |
| Tests | Vitest (unit, database/RLS), Playwright + Chrome (end-to-end) |
| Hosting | Vercel (Node runtime), Supabase (any region; Frankfurt recommended) |

Rendering model: `cacheComponents` is **off** and pages are `force-dynamic`. Content is admin-editable and must appear immediately; every request reads from Supabase (a handful of indexed queries per page, de-duplicated per request with React `cache()`).

## 3. Sitemap and routes

```
/                         → 307 to /en or /ar (cookie, then Accept-Language)
/[locale]                 Home: hero, date band, about + committee, 4 conference themes, 8 faculties, submission tracks + guidelines
/[locale]/faculties       Faculty index
/[locale]/faculties/[slug]  8 faculty pages, in tab order (physical-therapy, arts, nursing, computers-it, engineering, business-economics, dentistry, pharmacy)
/[locale]/submit/abstract  Abstract form (?faculty=slug preselects)
/[locale]/submit/project   Joint Collaborative Project form
/[locale]/track            Public status tracking (reference + tracking key, or leader ID + WhatsApp; POST only)
/[locale]/account[/sign-in]  Optional student accounts (404 unless a Super Admin enabled them)
/[locale]/admin/login | forgot-password | reset-password | setup (first Super Admin; 404 unless enabled)
/[locale]/admin            Dashboard (stats for reports/view-all roles; "my assignments" for reviewers)
/[locale]/admin/abstracts[/id]   List (scope all/mine/unassigned, search, filters, bulk status, bulk assign, export) / detail (team, evaluation, decision, team message, notes, reviewers, history, delete)
/[locale]/admin/projects[/id]    Same for projects (multi-faculty filter, video/GitHub links)
/[locale]/admin/reports    Reports & analytics
/[locale]/admin/faculties[/id|/new]  Faculty pages, images, research themes
/[locale]/admin/conference-themes | content | committee | settings
/[locale]/admin/users | roles | audit | account
/api/admin/export          CSV / XLSX (submissions.export + view_all; audited)
/auth/callback, /auth/confirm   Supabase e-mail link handlers (next restricted to /admin and /account)
/sitemap.xml, /robots.txt, /icon.svg
```

The eight faculty tabs are rendered from the database in `SiteHeader` (second navigation row on tablet/desktop, list in the mobile menu).

## 4. Source layout

```
src/
  proxy.ts                     locale redirect, admin session refresh, sign-in gate, idle/max-session timeouts,
                               student session refresh
  app/
    [locale]/layout.tsx        <html lang dir>, fonts, metadata
    [locale]/(site)/…          public pages (header + footer layout)
    [locale]/admin/(auth)/…    sign-in, forgot/reset password, first-Super-Admin setup
    [locale]/admin/(panel)/…   dashboard pages (permission-aware shell, forced password change)
    api/admin/export/route.ts  CSV/XLSX export
    auth/{callback,confirm}/route.ts
  actions/
    submit.ts                  public Server Actions: validation → honeypot/timing → rate limit → submit_* function
    track.ts                   public status lookup (rate limited, service role → track_submission)
    student.ts                 optional student e-mail-code sign-in
    admin/*.ts                 admin Server Actions (auth, submissions, content, users, roles)
  components/{site,forms,admin,track,account,ui}/
  lib/
    i18n/                      config + complete EN/AR dictionaries (type-checked to match)
    db/                        Prisma: role-scoped clients (index.ts), SQL functions (functions.ts), errors, connection
    supabase/                  Auth and Storage only: session (cookies), service-role, proxy clients
    data/                      typed queries (public + admin)
    validation/                shared rules (word count, phone, URLs, team rules)
    auth/admin.ts              permission guards for pages and actions (from admin_my_permissions)
    auth/password.ts           password policy;  auth/session.ts  idle / max-session policy
    auth/setup.ts              first-Super-Admin availability;  security.ts  IP, hashing, rate limit, constant-time compare
    content.ts, format.ts, export.ts, action-state.ts
  generated/prisma/            Prisma Client, generated on npm install (not in Git)
prisma/
  schema.prisma                the tables, as Prisma sees them
  setup.config.ts              npm run db:setup: creates the structure of a new database from the SQL files
  seed.ts, seed-data.ts        initial content (npm run db:seed)
prisma.config.ts               Prisma CLI settings; reads .env.local
supabase/
  migrations/                  13 ordered, idempotent SQL files: the source of truth for the database structure
  setup-all-in-one.sql         generated bundle for npm run db:setup and the SQL Editor
scripts/                       create-admin, bundle-migrations, local-postgres, run-e2e
tests/{unit,db,e2e}/
```

## 5. Database design

### Entity relationships

```
faculties 1───* themes (faculty_id NULL = conference-wide theme)
faculties 1───* abstract_submissions *───* themes          (via abstract_themes)
faculties *───* project_submissions  (via project_faculties)   project_submissions *───* themes (via project_themes)
teams 1───1 abstract_submissions | project_submissions
teams 1───* team_members
submission_status_history  (audit trail per submission)
admin_users *───1 admin_roles 1───* role_permissions *───1 admin_permissions
admin_users 1───1 auth.users
admin_users *───1 faculties  (assigned_faculty_id: where a person belongs)
admin_users *───* faculties  (via admin_user_faculties: whose submissions they may see)
submission_assignments (submission ↔ reviewer), submission_reviews (one evaluation per reviewer)
admin_audit_log
site_settings (singleton), content_blocks (bilingual CMS text), committee_members
private.rate_limit_hits, private.tracking_attempts (not exposed through the API)
```

### Tables (public schema)

| Table | Purpose | Key rules |
|---|---|---|
| `faculties` | 8 faculties, bilingual names, intros, page text, dean, icon, images, order, published | unique `slug` (kebab-case) |
| `themes` | research themes; conference themes when `faculty_id is null` | bilingual title/description/areas; `is_published`; `needs_review` + `review_note` + `source_ref` for provenance |
| `site_settings` | single row: names, tagline, dates, deadlines (Cairo time), open/closed, word limits, team size limits, mandatory links, contact, social, logos | check constraints on ranges |
| `content_blocks` | editable bilingual text (hero, about, guidelines, confirmation, footer…) | tokens like `{abstract_word_limit}` filled at render |
| `committee_members` | patronage and organising committee from the flyer | group `patron`/`committee` |
| `teams` | group name, supervisor, WhatsApp (normalised `+?digits`) | |
| `team_members` | student ID, full name, leader flag, position | **unique (team, lower(student_id))**, **partial unique index: one leader**, deferred trigger: **exactly one leader, ≥ 1 member** |
| `abstract_submissions` | one faculty, main theme (`theme_id`, the first chosen one), abstract text, word count, status, notes, team message, tracking-key hash, optional `submitted_by` (student account) | trigger: theme belongs to the faculty; unique `reference_code`, `idempotency_key`, `content_hash` |
| `project_submissions` | title, description, video URL, GitHub URL, main theme, status (+ same tracking/message/account columns) | URL checks; deferred trigger: ≥ 1 faculty and theme belongs to one of them |
| `project_faculties` | many-to-many project ↔ faculty | PK (project, faculty) |
| `abstract_themes`, `project_themes` | every chosen theme | PK (submission, theme); deferred triggers: at least one, only themes of the submission's faculties. A conference theme is accepted only on submissions that already had it |
| `submission_status_history` | every status change with note, actor, time | written by functions |
| `admin_users` | role key (FK to `admin_roles`), active flag, `must_change_password`, `last_sign_in_at` | `assigned_faculty_id`; triggers: the last active super admin cannot be removed/demoted, nobody changes their own role, status or faculty |
| `admin_user_faculties` | allowed faculties: whose joint projects with the assigned faculty an admin may see | PK (user, faculty); readable by the person and by `users.manage`; written only by `admin_save_user` |
| `admin_roles` | system roles (`super_admin`, `conference_admin`, `reviewer`, `read_only`) + custom roles; bilingual names | system roles cannot be deleted or renamed |
| `admin_permissions` | 14 permission keys with bilingual labels; `grantable = false` for `users.manage`, `audit.view` | |
| `role_permissions` | the permission matrix | trigger: reserved permissions only for super_admin |
| `submission_assignments` | which reviewer evaluates which submission | PK (type, id, reviewer) |
| `submission_reviews` | recommendation (accept / minor / major revision / reject), score 1–10, comments | one row per reviewer per submission |
| `admin_audit_log` | who did what, when (sign-ins, exports, status, assignments, settings, users, roles) | written only by definer functions/triggers |

Status enum: `submitted`, `under_review`, `accepted`, `rejected`, `needs_revision`.

### Functions

| Function | Executable by | Purpose |
|---|---|---|
| `submit_abstract(jsonb)`, `submit_project(jsonb)` | service role only | full validation (deadline, open/closed, every theme belongs to a chosen faculty, no repeats, word limits, team rules, URLs, student account when required), atomic insert, random reference `IUSF27-A/P-XXXXXX`, 12-character tracking key (only its SHA-256 hash is stored; a replay of the same form session issues a fresh key, identical content from elsewhere gets none) |
| `track_submission(ref, key, student_id, whatsapp)` | service role only | verifies key or leader ID + phone; 8 failures per reference per hour lock it; returns status, timeline, team message — no IDs, phones or notes |
| `student_my_submissions()` | authenticated | the caller's own submissions (student-accounts mode) |
| `check_rate_limit(key, max, window)` | service role only | fixed-window limiter (hashed keys) |
| `admin_my_permissions()` | authenticated | role, names and effective permissions for the UI |
| `admin_list_submissions(…, p_scope)` / `admin_get_submission` | `view_all`, or `review` for assigned ones | lists/details of the visible submissions (*Access by faculty*); contact data masked without `view_contact`, except in joint projects for holders of `view_all`; ID/phone search only where it is shown |
| `admin_export_submissions` | `export` + `view_all` | full rows for CSV/XLSX; audited |
| `admin_set_status`, `admin_set_team_message` | `decide` | bulk status + note; message shown on the tracking page |
| `admin_set_notes` | `notes` | internal notes |
| `admin_reviewer_options`, `admin_assign_reviewer` | `assign` | reviewer list with open workload; bulk assign/unassign |
| `admin_save_review` | `review` + assigned | create/update own evaluation |
| `admin_dashboard_stats`, `admin_reports` | `reports.view` (stats also `view_all`) | dashboard and reports |
| `admin_my_overview` | any admin | reviewer's assigned / evaluated counts |
| `admin_audit_list` | `audit.view` | audit log |
| `admin_save_user(…)` | `users.manage` | creates or changes an admin: role, status, assigned and allowed faculties, all or nothing |
| `admin_delete_submission` | `delete` | removes spam/test submissions with assignments and reviews |
| `admin_record_sign_in`, `admin_password_changed`, `admin_log_event` | admins | session bookkeeping + audit |
| `private.visible_submissions(type, user)` | the functions below | **the rule of access by faculty, written once**: the ids of the submissions a person may see |
| `private.submission_in_scope(…)`, `require_scope(…)`, `scope_faculties(…)` | the `admin_*` functions | is one submission visible; refuse a submission that is not with `42501`; the faculties for filters and statistics |
| `private.has_permission(…)`, `has_any_permission(…)`, `can_view_submission(…)` | RLS policies and functions | active admin, no pending password change, role holds the permission (`SECURITY DEFINER`, fixed `search_path`) |

### Row Level Security and permission summary

| Data | anon | any signed-in user | admin (by permission) |
|---|---|---|---|
| faculties / themes / committee | read published | read published | read all; write with `faculties.manage` / `content.manage` |
| site_settings / content_blocks | read | read | update with `settings.manage` / `content.manage`; student-account switch only with `users.manage` (trigger) |
| teams, members, submissions, history, assignments, reviews, audit log | — | — (no table grants) | only through `admin_*` functions, which check permissions and access by faculty and mask contacts |
| submission writes | via `submit_*` (server, service role) | — | status / notes / messages / assignments / evaluations via functions |
| admin_users, admin_user_faculties | — | own rows | read all with `users.manage`; nobody writes their own access |
| admin_roles / role_permissions | — | read if admin | write with `users.manage` (reserved permissions blocked by trigger) |
| storage `public-media` | read | read | upload/replace/delete with any content-management permission |

Default permission matrix:

| Permission | super_admin | conference_admin | reviewer | read_only |
|---|:-:|:-:|:-:|:-:|
| submissions.view_all | ✔ | ✔ | (assigned only) | ✔ |
| submissions.view_contact | ✔ | ✔ | — | — |
| submissions.review | ✔ | ✔ | ✔ | — |
| submissions.assign / decide / notes / export | ✔ | ✔ | — | — |
| submissions.delete | ✔ | — | — | — |
| faculties.manage / content.manage / settings.manage | ✔ | ✔ | — | — |
| reports.view | ✔ | ✔ | — | ✔ |
| users.manage / audit.view (reserved) | ✔ | — | — | — |

Grants are explicit (not reliant on platform defaults) and `EXECUTE` on submission and tracking functions is revoked from `anon`/`authenticated`.

### Access by faculty

A permission says **what** an admin can do, the faculties say **with which submissions**. Both are needed, and both are checked in PostgreSQL. The rule is in one place, `private.visible_submissions`:

| Person | Abstracts | Projects |
|---|---|---|
| active super admin | all | all |
| any other active admin | those of their assigned faculty | those of their assigned faculty alone, and joint ones with their assigned faculty **and** at least one *other* allowed faculty |
| inactive, or without an assigned faculty | none | none |


- `admin_list_submissions`, `admin_get_submission`, `admin_export_submissions`, `admin_dashboard_stats`, `admin_reports`, `admin_my_overview` return only submissions of `private.visible_submissions()`. Counts and pages are calculated after this limit. Filters and ids in a request can narrow this, never widen it.
- `admin_set_status`, `admin_set_notes`, `admin_set_team_message`, `admin_assign_reviewer`, `admin_save_review`, `admin_delete_submission` refuse the whole call if one submission is not visible.
- A visible project is shown whole, with its other faculties, since it is one record.
- The assigned faculty in the list of allowed ones does not count: otherwise it would open its joint projects with every faculty. The form does not offer it, and saving leaves it out.
- An assigned reviewer needs the faculties as well: taking one away hides the joint project at once. `admin_assign_reviewer` refuses a reviewer who can't see the submission, so an abstract goes to reviewers of its faculty or to super admins.
- The rights of each request are read from the database, not from the session, so a change applies to the next request.
- `src/lib/auth/faculty-access.ts` repeats the rule for what the pages show (who can be offered as a reviewer, which faculties the filter lists). It never decides about access.

### Prisma

**Queries.** `dbAsAnon()`, `dbAsUser(id)` and `dbAsService()` return a Prisma Client without `$transaction`: each query is its own transaction, because the role is set per transaction. Changes that must succeed together belong in an SQL function. Each transaction also runs in UTC, because Prisma's driver sends and reads times without their time zone. Pass only ids to `dbAsUser` that Supabase Auth has just verified (`auth.getUser()` or a successful sign-in).

**SQL functions** are called with `callFunction(db, name, args)`. Their names, argument types and results are listed once, in `src/lib/db/functions.ts`.

**Errors.** `dbError(scope, e)` logs a failed query and returns the PostgreSQL code (`42501` no permission, `23505` duplicate, `23503` still in use…) and message. Prisma's own message repeats the query, so it is never shown to visitors.

**Changing the structure.** Constraints, policies, triggers and functions cannot be expressed in a Prisma schema, so the SQL files stay in charge:

1. Add a new file to `supabase/migrations/`, run `npm run db:bundle` and apply the file (`DEPLOYMENT_GUIDE.md §5`).
2. Make the same change in `prisma/schema.prisma` (and in `src/lib/db/functions.ts` for a function), then run `npx prisma generate`.
3. Run `npm run test:db`: it fails if a table, column, type or function differs between the two.

`prisma db push` and `prisma migrate` are switched off: `prisma.config.ts` deliberately contains no database address. On a new database they would create the tables without Row Level Security, open to anyone who has the public API key. `npm run db:setup` uses Prisma only to send the SQL files (`prisma db execute`); its config file refuses every other command.

**Initial content.** `prisma/seed.ts` adds the rows of `prisma/seed-data.ts` that are missing, in one transaction, and never changes existing ones. It connects with the rights of `DATABASE_URL` and is not limited by RLS. The roles and the permission matrix are not content: the code depends on them, so they stay in migration `…000600`.

## 6. Submission flow

```
Browser form ──(client validation, live)──▶ Server Action submitAbstract()
   1. environment configured?
   2. honeypot empty and form open ≥ 2 s (bot check)
   3. settings: submissions open, deadline not passed
   4. shared validation (same rules as the browser)
   5. rate limit: 8 per 10 min per hashed IP (check_rate_limit)
   6. submit_abstract(payload) ─────── PostgreSQL validates again, inserts atomically,
                                       deferred triggers re-check leader/faculty rules at COMMIT
   7. → { reference_code, tracking_key, duplicate } ──▶ confirmation screen
        (copy, print, download receipt, share the reference on WhatsApp, link to /track)
```

Duplicate protection: the form carries an idempotency key (UUID per form session); the button is disabled while sending; the database returns the original reference for a replay or for identical content.

Input preservation: the form saves a draft to `sessionStorage` on every change; switching language (full page load to `/ar/...`) or reloading restores it; it is cleared after a successful submission.

## 7. Authentication and authorisation

- **Public visitors and student teams** never need an account. Each submission returns a reference and a private tracking key; `/track` verifies either the key or the leader's student ID + WhatsApp number (server action → service role → `track_submission`). Spam protection: honeypot, minimum fill time, per-network rate limits, per-reference lock-out.
- **Admins**: Supabase Auth e-mail + password. Sessions live in HTTP-only cookies (`@supabase/ssr`). Sign-in is rate limited (10 / 15 min per network + e-mail, 50 per network) and recorded in the audit log.
- `proxy.ts` refreshes the session on `/[locale]/admin/*`, redirects anonymous visitors to sign-in, and ends sessions after `ADMIN_IDLE_TIMEOUT_MINUTES` without requests or `ADMIN_MAX_SESSION_HOURS` after sign-in (HTTP-only `iusf_admin_seen` / `iusf_admin_since` cookies).
- Every admin page calls `requireAdminPage(locale, permission)`; every admin Server Action calls `guardAction(permission)`; navigation hides what the role cannot open; the database checks the same permission again (RLS + checks inside every `admin_*` function). Permissions are read from the database, so matrix changes apply on the next request.
- **Require a new password** (Admin users) sets `must_change_password`; creating an account does not. The panel then shows only the "choose your own password" form and `private.has_permission()` returns false until it is changed.
- **First Super Admin**: `/[locale]/admin/setup` works only with `ADMIN_SETUP_TOKEN` (24+ chars, constant-time comparison, 5 tries/hour, fail-closed limiter) and while no active Super Admin exists; alternatively `npm run admin:create` or SQL. No credentials exist in the code.
- **Password reset / invitations**: `/[locale]/admin/forgot-password` → Supabase e-mail → `/auth/confirm` (token hash) or `/auth/callback` (PKCE) → `/[locale]/admin/reset-password`. Changing a password on *My account* needs the current password and signs out other devices; *Sign out on all devices* revokes every session.
- **Optional student accounts** (`site_settings.require_student_accounts`, Super Admin only): e-mail one-time code; submissions carry `submitted_by`; `/account` lists the student's own submissions; admin addresses are refused so the dashboard always requires a password.

## 8. Internationalisation

- Locale-prefixed routes (`/en`, `/ar`); `<html lang dir>` set in the root layout; logical CSS properties (`ms-`, `ps-`, `start-`, `text-end`) so one layout mirrors correctly.
- UI strings: `src/lib/i18n/dictionaries/en.ts` and `ar.ts`; the Arabic file is typed against the English one, and a unit test checks identical keys, no empty strings, matching placeholders and Arabic script.
- Content: every database field exists in `_en` and `_ar` versions; `pick()` falls back to the other language if one is empty.
- Dates use Cairo time and Latin digits in both languages (consistent with reference numbers); charts keep a left-to-right time axis.

## 9. Design system

Aligned with the Innovation University website (iu.edu.eg): purple utility bar, purple structure and links, the university's orange for calls to action, near-black footer, light grey section backgrounds, square-ish 4 px buttons.

| Token | Value | Use |
|---|---|---|
| brand-700 (university purple) | `#654b99` | utility bar, links, primary buttons, chart series 1 |
| brand-900 / brand-950 | `#2b2140` / `#141414` | headings, date band, confirmation header / footer, admin sidebar |
| accent-600 / 700 (university orange) | `#d93d0f` / `#b5360f` | "Submit" calls to action (white text 4.5:1), deadlines (6.0:1) |
| accent-500 | `#f14d20` | focus ring, decorative accents, chart series 2 (`#d93d0f`; purple/orange pair validated: CVD ΔE 21.5) |
| brand-50 | `#f5f5f5` | alternate sections, admin background |
| verdigris | `#237f74` | leader, success |

Typography: Readex Pro for all text (it covers Arabic); English section headings in Playfair Display 700, echoing the university site's serif headings; the flyer's italic serif tagline is kept.

Signature elements taken from the flyer: the full-width **date band**, the italic serif **tagline**, the numbered **conference themes**. The hero's "faculty constellation" links all eight faculties to the forum and to each other; it is the only ambient motion and respects `prefers-reduced-motion`.

The university logo is **never redrawn**: the header and footer show the official logo files published on iu.edu.eg (or copies uploaded in Settings → University logo); if they cannot load, a text wordmark is shown.

## 10. Configuration points (no code changes needed)

Dates, deadlines, open/closed, word limits, team-size limits, contact details, social links, logos, all website text, faculties, themes, committee, admin users, roles and their permissions, online tracking on/off, student accounts on/off and e-mail domain — all in the dashboard.

Environment: the connection settings in `.env.example`; optional `ADMIN_SETUP_TOKEN`, `ADMIN_IDLE_TIMEOUT_MINUTES`, `ADMIN_MAX_SESSION_HOURS`, `DATABASE_CA_CERT`.

Code-level constants: faculty display order (`src/lib/faculty-order.ts`; the *Order* field only places faculties that are not in that list), submission rate limit (`src/actions/submit.ts`), sign-in / reset / tracking / code limits (`src/actions/admin/auth.ts`, `track.ts`, `student.ts`), tracking lock-out (8 per hour, `track_submission`), password policy (`src/lib/auth/password.ts`), minimum fill time (2 s), minimum text length (10 words), technical team cap (50).
