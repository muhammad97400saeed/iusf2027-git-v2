# IUSF 2027 — Innovation University Student Forum

Bilingual (English / العربية) conference website for **IUSF 2027**, 20 April 2027 (submissions until 20 March 2027): the forum, its four conference themes, eight faculty pages with their final research themes, account-free submission of abstracts and Joint Collaborative Projects with online status tracking, and a role-based admin dashboard with access by faculty — styled after the Innovation University website (iu.edu.eg).

**Stack:** Next.js 16 (App Router, TypeScript) · Tailwind CSS 4 · Supabase (PostgreSQL + Row Level Security, Auth, Storage) · Prisma 7 (database access and seeding) · Vercel.

## What's inside

| Area | Highlights |
|---|---|
| Public site | Home designed after the conference flyer; 8 faculty tabs and pages; 4 conference themes; committee; submission tracks and guidelines; full RTL Arabic |
| Submissions | no student accounts needed; each submission gets a reference number and a private tracking key (receipt download, print, WhatsApp share); `/track` shows status, history and the organisers' message after verifying the key or the leader's student ID + WhatsApp number |
| Abstract form | one faculty, one or more of its themes (checkboxes; changing the faculty clears them), 250-word live counter, supervisor, WhatsApp, dynamic team with exactly one leader, duplicate-ID checks, reference number `IUSF27-A-XXXXXX` |
| Joint Collaborative Project | one or more faculties, themes of the selected faculties only (checkboxes), project title/description, video + GitHub links (both required), same team rules, `IUSF27-P-XXXXXX` |
| Admin | dashboard with stats and charts; abstracts/projects search, filters, bulk status changes and reviewer assignment, evaluations (recommendation, score, comments), team messages, notes, history, CSV/Excel export; reports & analytics; faculties, themes, conference themes, website text (EN/AR), committee, settings; admin users (invitations or temporary passwords), roles & permissions, audit log, my account |
| Roles | **Super Admin** (everything), **Conference Admin** (submissions + conference content), **Reviewer** (evaluates assigned submissions, contacts masked), **Read-Only Admin** (records and reports, no changes); permissions editable and custom roles possible. Every admin except a Super Admin sees, reviews and exports only the submissions of their **allowed faculties**; the **assigned faculty** says where a person belongs and gives no access |
| Security | Supabase Auth; permissions enforced in pages, server actions **and** PostgreSQL (RLS + permission checks in every admin function); submission tables never readable directly; contact-data masking; audit log; rate-limited sign-in, reset, submission and tracking; idle timeout, maximum session length, sign out everywhere, forced change of temporary passwords; one-time token-gated first-Super-Admin setup; optional student accounts only when a Super Admin enables them; no credentials in code, no secrets in the browser |

## Quick start (local)

```bash
npm ci
cp .env.example .env.local        # fill in your Supabase URL, keys and database connection strings
npm run db:setup                   # tables, access rules and functions (DEPLOYMENT_GUIDE.md §5)
npm run db:seed                    # initial settings, faculties, themes, committee and texts
npm run admin:create -- --email you@example.com --password 'a-strong-password' --name "Your Name" --role super_admin
#   (or set ADMIN_SETUP_TOKEN and open /en/admin/setup — DEPLOYMENT_GUIDE.md §6.5)
npm run dev                        # http://localhost:3000
```

## Documentation

| File | Contents |
|---|---|
| [`DEPLOYMENT_GUIDE.md`](DEPLOYMENT_GUIDE.md) | Supabase, first Super Admin, roles, sessions, e-mail templates, GitHub, Vercel, domain, redirect URLs, backups, troubleshooting — step by step |
| [`docs/REQUIREMENTS_SPEC.md`](docs/REQUIREMENTS_SPEC.md) | Everything extracted from `proj.docx` and from the final theme document, and the list of unclear items |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Routes, components, database schema, permission matrix and RLS, flows, authentication, i18n, design tokens |
| [`docs/TESTING_REPORT.md`](docs/TESTING_REPORT.md) | Results of type checks, lint, unit, database/RLS, end-to-end and accessibility tests |
| [`docs/screenshots/`](docs/screenshots) | Screenshots of the site and dashboard (desktop and mobile, EN and AR) |

## Scripts

`dev` · `build` · `start` · `typecheck` · `lint` · `test` (unit) · `test:db` (PostgreSQL/RLS) · `test:e2e` (browser) · `test:a11y` · `admin:create` · `db:setup` · `db:seed` · `db:bundle`

## Content provenance

The 40 faculty themes are those of the university's final theme document (Arabic, December 2026). English titles come from the bilingual sheets in `proj.docx` where they exist (Computers & IT, Engineering, Pharmacy); the others are translations. Translations made by the development team are flagged **needs review** in the dashboard (Faculties & themes). The header and footer use the official Innovation University logo files published on iu.edu.eg (replaceable in *Settings → University logo*); if they cannot load, the name is shown as text — the logo is never redrawn.
