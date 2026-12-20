# IUSF 2027 — Testing Report

**Date:** 17 December 2026 (own faculty, and joint projects with allowed faculties) · **Build:** Next.js 16.5.1, React 19.3, Prisma 7.10, Supabase JS 2.120, PostgreSQL 17 · **Result: all automated checks pass.**

| Check | Command | Result |
|---|---|---|
| TypeScript (strict) | `npm run typecheck` | ✅ 0 errors |
| ESLint (Next.js + React Compiler rules) | `npm run lint` | ✅ 0 problems |
| Production build | `npm run build` | ✅ succeeds (also succeeds with **no** environment variables set) |
| Unit tests | `npm test` | ✅ **85 / 85** |
| Database, RLS and Prisma tests | `npm run test:db` | ✅ **154 / 154** |
| End-to-end browser tests | `npm run test:e2e` | ✅ **32 / 32** |
| Accessibility scan (axe-core, WCAG 2.1 A/AA) | `npm run test:a11y` | ✅ **0 violations** on 18 pages (EN + AR, public, tracking, admin incl. roles, users, reports, audit, account; forms with the theme checkboxes open, users with the edit row open) |
| Dependency audit (`npm audit --omit=dev`) | — | ⚠️ 5 *moderate* advisories, see §6 |

## 1. Test environment — what was real and what was emulated

| Component | In these tests |
|---|---|
| Next.js application | **Real** production build (`next build` + `next start`) |
| Prisma Client | **Real**, connected with a login that is not a superuser, like `postgres` on Supabase |
| `@supabase/supabase-js` / `@supabase/ssr` (Auth and Storage) | **Real** libraries, unchanged code paths |
| PostgreSQL schema, constraints, triggers, functions, **Row Level Security**, grants | **Real** — PostgreSQL 17 with the twelve project migrations and the Prisma seeder applied. Upgrading was tested too: a database as it was before migrations 800 and 900, with three submissions (one under a conference theme), keeps every submission unchanged and ends with the same content as a new one |
| Supabase roles (`anon`, `authenticated`, `service_role`), `auth.uid()`, storage tables | Emulated in `tests/db/supabase-stub.sql` (same names and semantics as Supabase) |
| Supabase HTTP APIs (PostgREST, GoTrue auth, Storage) | **Emulated** by `tests/e2e/supabase-shim.mjs`; the website uses it only for Auth and Storage. Each request runs in a transaction as the JWT's role with `request.jwt.claims` set — exactly how PostgREST applies RLS. Auth emulation includes server-side sessions (revoked by global sign-out), e-mail one-time codes (readable by the tests) and invitations |
| Browser | Google Chrome (headless) via Playwright |

The real Supabase CLI (Docker) and the PostgREST/GoTrue binaries could not be downloaded in the build environment, hence the HTTP emulation. Everything security-relevant (RLS, grants, SQL validation) ran on real PostgreSQL. The way Prisma switches roles was also checked on a real Supabase project, with read-only queries through both poolers: 75 parallel queries each ran as the right person, and no role was left on a connection afterwards. `npm run db:setup` and `npm run db:seed` then set up that project: its tables, constraints, rules, rights, functions and content are identical to the tested ones, the public API key can read only the five content tables and change nothing, and a submission could be sent and tracked (in a transaction that was rolled back). **Not covered automatically:** real e-mail delivery (password reset, invitations, student codes), Supabase's own password policy settings, Vercel hosting, DNS/HTTPS. These are covered by the manual checklist in `DEPLOYMENT_GUIDE.md §15`, which should be run once on the production project.

## 2. Acceptance criteria (brief §12) → evidence

### Website
| Criterion | Evidence | Status |
|---|---|---|
| All eight faculty pages work | E2E *All eight faculty pages…* opens every tab in EN and AR, counts themes (6/5/5/5/4/4/5/6) and checks that no placeholder text is left | ✅ |
| All navigation links work | E2E *Footer and navigation links resolve* requests every internal link (200) | ✅ |
| Faculty themes display correctly | Same test + unit/DB counts (44 themes: 4 conference + 40 faculty) | ✅ |
| Arabic and English layouts work | E2E checks `lang`/`dir`, Arabic form submission, Arabic admin list; screenshots 01, 04, 10, 11, 27 | ✅ |
| Mobile layouts are responsive | E2E at 390, 820, 1024 and 1280 px: no horizontal overflow on 5 pages, the forms with every theme open; screenshots 02, 06, 12 | ✅ |

### Abstract form
| Criterion | Evidence | Status |
|---|---|---|
| Exactly one faculty | E2E: radio group, checking a second faculty unchecks the first; DB test rejects unknown faculty | ✅ |
| One or more themes, only of that faculty | E2E: no themes before a faculty is chosen; changing the faculty clears the choice; unit + DB refuse none, repeated, unknown, conference and other faculties' themes, also among valid ones | ✅ |
| Abstract ≤ 250 words | E2E counter (251 → "1 words over the limit"); unit + DB: 251 refused, exactly 250 (Arabic, mixed whitespace) accepted; JS and SQL word counters proven identical | ✅ |
| Dynamic team members | E2E add ×2 / remove / leader moves | ✅ |
| Exactly one team leader | E2E radio group; unit + DB: 0 and 2 leaders refused; DB direct insert of 2 leaders → unique violation; 0 leaders → commit-time trigger error | ✅ |
| Duplicate student IDs rejected | E2E inline error; unit + DB (case-insensitive) | ✅ |
| Data saved in Supabase | E2E verifies the row, team, 3 members, leader name, normalised WhatsApp, word count in PostgreSQL | ✅ |

### Project form
| Criterion | Evidence | Status |
|---|---|---|
| Multiple faculties | E2E: 2 faculties saved in `project_faculties`; themes of both offered, others not | ✅ |
| Themes follow the faculties | E2E: adding a faculty adds its themes and keeps the choice, removing it takes away only its own, every theme appears once; DB: direct writes that do not fit are refused at commit | ✅ |
| Dynamic team / one leader | Same components and DB rules as abstracts | ✅ |
| Video and GitHub URLs validated | E2E: invalid values refused, `youtu.be/…` and `github.com/…/x.git` normalised; unit + DB tests; mandatory switch tested | ✅ |
| Data saved in Supabase | E2E checks URLs and faculties in PostgreSQL | ✅ |

### Admin
| Criterion | Evidence | Status |
|---|---|---|
| Admin can manage faculty themes | E2E editor adds a theme → visible on the faculty page and in the form → unpublishes → hidden | ✅ |
| Admin can review abstracts and projects | E2E reviewer changes status with note; history row with reviewer id verified | ✅ |
| Filters and search work | E2E search by member name, status filter (empty state), faculty filter on projects; DB test for search by reference / leader | ✅ |
| Status changes persist | Verified in PostgreSQL | ✅ |
| Exports work | E2E CSV (Arabic + English text) and Excel (valid XLSX, Arabic RTL sheets, members sheet) | ✅ |
| Unauthorised users cannot access admin functionality | E2E: redirect to login, wrong password, non-admin account → "No admin access", export API → 403, reviewer → settings forbidden; DB: anon/non-admin/inactive admin blocked from every table and function | ✅ |

### Authentication & access management (second brief)
| Requirement | Evidence | Status |
|---|---|---|
| Public visitors: no login, full public pages | E2E home/faculty/link tests run signed-out; all public routes 200 | ✅ |
| Students submit without accounts; unique reference; confirmation page + confirmation method | E2E abstract/project/Arabic submissions signed-out; confirmation shows reference + tracking key, *Download receipt*, *Print*, *Share on WhatsApp*, *Track this submission*; key stored only as a hash (verified in PostgreSQL) | ✅ |
| Status tracking with reference + secure verification | E2E *Public tracking*: wrong key refused, key (case/format-insensitive) works, leader student ID + local-format WhatsApp works in Arabic, no IDs/phones on the page or in the URL; DB: lock-out after 8 failures/hour, replay issues a new key and invalidates the old one, duplicates get no key, tracking can be switched off | ✅ |
| Spam protection, rate limiting, server-side validation | Honeypot + 2 s fill time (E2E), per-network limits on submit/track/sign-in/reset/codes, all rules re-checked in PostgreSQL (DB tests) | ✅ |
| Dedicated admin login; every admin area requires authentication | E2E: anonymous → login redirect; non-admin → "No admin access"; export API 403 | ✅ |
| Super Admin / Conference Admin / Reviewer / Read-Only Admin | DB *roles and permissions* + *review workflow* suites; E2E *Reviewer*, *Review workflow*, *Read-only admin*, *Conference admin*, *Super admin* tests | ✅ |
| Reviewer: view and evaluate **assigned** submissions only | DB: unassigned → nothing, evaluation refused; assigned → masked contacts, evaluation saved/updated, cannot change status; E2E end to end | ✅ |
| Read-only: view records and reports without modifying | DB: every write function and export → 42501; E2E: no status/notes forms, no exports (UI + API 403), reports visible, content page forbidden | ✅ |
| Access by faculty: everyone except a Super Admin sees the abstracts and projects of the assigned faculty, **and** its joint projects with at least one allowed faculty; nothing else | DB *access by faculty* (34 tests): lists, details, search, filters, paging, statistics, reports and exports follow the rule for every combination of faculties; a mixed selection changes nothing; with no allowed faculty the own faculty stays visible; without an assigned faculty nothing is; same for Read-Only, Reviewer (with assignment) and inactive accounts; nobody changes their own access, not even directly in the tables. E2E: an admin of Engineering with Computers & IT and Physical Therapy sees, opens and exports their five projects out of eight and only the Engineering abstract; addresses, filters, search and export parameters give nothing more; changes apply from the next request; a deactivated account is refused although its session is still open | ✅ |
| Configurable roles | E2E creates a custom role copying Read-Only, adds a permission, deletes it; DB: reserved permissions (`users.manage`, `audit.view`) cannot be granted, system roles cannot be deleted, custom roles cannot pose as system roles | ✅ |
| Server + RLS enforcement; no submission data to unauthorised users | DB: no signed-in user can `SELECT` submission tables; all access through permission-checked definer functions; ID/phone search disabled without the contact permission | ✅ |
| No public/hardcoded credentials; secure first Super Admin | Code contains no credentials; setup page 404 while a Super Admin exists (E2E), token-gated, constant-time, fail-closed rate limit; CLI and SQL alternatives documented | ✅ |
| Password reset and session management | Reset flow (from the first release); E2E: a password set by a Super Admin works right away; *Require a new password* forces a change before any access (DB: no permissions until changed), current password required on *My account*, idle timeout signs out with a reason, *Sign out on all devices* ends the other browser's session | ✅ |
| Protect sensitive student information | Masking for roles without `view_contact` (DB + E2E), tracking page shows no PII, exports audited, audit log for sign-ins/exports/status/assignments/settings/roles | ✅ |
| Student accounts only if enabled by the Super Admin | E2E: `/en/account` 404 by default; Super Admin enables → forms require sign-in → e-mail code → submission linked → *My submissions* lists it; admin e-mail refused; DB: only `users.manage` can flip the switch | ✅ |
| Same application and design system | Public site and dashboard share components and tokens; re-skinned to the iu.edu.eg identity (screenshots 00, 09, 30–38) | ✅ |

### Production
| Criterion | Evidence | Status |
|---|---|---|
| Build succeeds | `next build` ✅ | ✅ |
| TypeScript checks pass | `tsc --noEmit` ✅ | ✅ |
| No critical runtime errors | E2E run with no server errors; error boundaries for failures | ✅ |
| No broken routes | link crawl + 404 test | ✅ |
| No exposed secrets | service key only read in `src/lib/env.ts` (throws if called in a browser) and server modules marked `server-only`; `.env*` git-ignored; grep shows no key in client code | ✅ |
| Supabase RLS policies verified | 154 database tests (§4) | ✅ |
| Vercel deployment configuration valid | standard Next.js project, no custom build settings, Node runtime, `serverExternalPackages` for the Excel library (write-excel-file); verified build without env vars | ✅ (live deploy is a manual step) |

## 3. Unit tests (85) — `tests/unit`

- **text.test.ts** — word counting (empty, whitespace, Arabic, mixed, NBSP, zero-width, exactly 250), phone normalisation, wa.me links (+20 for local numbers), GitHub/URL normalisation.
- **schemas.test.ts** — shared form validation: valid abstract; several themes; conference themes refused; rejection cases (word limit, too short, theme/faculty mismatch, unknown faculty, invalid phone, missing fields, no members, 0 or 2 leaders, duplicate IDs, invalid ID, missing name); team-size limits; malformed payload; project: multi-faculty, normalised links, 7 rejection cases, mandatory links.
- **i18n.test.ts** — EN and AR dictionaries have identical keys, no empty strings, matching `{placeholders}`, Arabic text in Arabic.
- **auth.test.ts** — password policy (length, character classes, repeated characters, e-mail name, mismatch, 72-char cap), session policy defaults/clamping and idle/expired verdicts, permission list identical to the one seeded by migration 600, reserved permissions, the four system roles.
- **faculty-access.test.ts** — the rule of access by faculty as the pages use it: every example of the specification, the assigned faculty ticked as allowed too, no assigned or allowed faculty, abstracts, Super Admin.
- **helpers.test.ts** — rich-text parsing, content tokens, date range/deadline formatting, days-left in Cairo time, deadline input round-trip incl. summer time, CSV BOM/escaping/formula-injection protection.

## 4. Database, RLS and Prisma tests (154) — `tests/db`

### `database.test.ts` (137)

- **Rights:** visitors can change no table, signed-in users only the eight that admins edit (and there the access rules decide); in the private schema only the five permission checks can be called.
- **Public (anon):** reads published faculties (8) and themes (44); unpublished faculty hides itself and its themes; unpublished theme hidden; **cannot read** teams, team members, abstracts, projects, project faculties, history, assignments, reviews, audit log, admin users; cannot write content; cannot call `submit_*`, `track_submission`, admin functions or the rate limiter; cannot reach the private schema.
- **submit_abstract:** valid submission (reference format, normalised phone, 2 members, 1 leader, history row); every chosen theme stored; the single theme of a page opened before the update accepted; idempotent replay; content duplicate detected even with different spacing/case; 24 rejection cases; 250-word Arabic text accepted; deadline, closed switch, min/max team size from settings; SQL and JS word counters agree.
- **submit_project:** multi-faculty save, themes of several faculties, GitHub URL normalisation, locale; 12 rejection cases; mandatory link settings.
- **Integrity (defence in depth, direct writes as service role):** two leaders, no leader, duplicate IDs, theme of another faculty, last theme or a still needed faculty removed, a used theme moved to another faculty — all refused by constraints/triggers. Submissions from before the update keep their conference theme and can still be reviewed.
- **Roles and permissions:** signed-in non-admin cannot read submission tables or call any admin function; inactive admin = non-admin; effective permissions per role; Conference Admin manages content/settings (with `updated_by` stamping) but not users, roles or the audit log; Reviewer and Read-Only cannot edit content; Super Admin customises the matrix, reserved permissions and system roles protected, custom roles cannot become system roles; last Super Admin cannot be demoted, nobody changes their own access; storage uploads only for content managers.
- **Access by faculty:** see §2; also: reviewers get only submissions they may see, and lose joint projects with the faculty; saving an admin is all or nothing and audited; deleting a faculty clears it from the admins.
- **Review workflow:** reviewers see nothing until assigned; only `assign` holders assign, only to roles that can review; reviewer list scope forced to "mine", contacts masked, ID search returns nothing; evaluation upsert; reviewer cannot decide; Conference Admin sees all evaluations, decides, messages the team; dashboard/report counters; Read-Only blocked from every write and export; exports audited; only Super Admin deletes (assignments and reviews removed too); list/filter/search/detail for full-access roles.
- **Tracking:** key format, key and leader-details verification, no PII in the result, lock-out, key rotation on replay, no key for duplicates, decision + message visible, switch off.
- **Student accounts & sessions:** off by default; when required, anonymous submissions refused and linked ones accepted; `student_my_submissions` returns only the caller's rows without PII; only Super Admins can switch the mode; temporary password grants no rights until changed; sign-ins, password changes and settings changes audited.
- **Masking helpers** for phone numbers and student IDs.
- **Rate limiting:** allows up to the limit, then refuses.

### `prisma.test.ts` (17)

Runs the website's own database code (`src/lib/db`, `src/lib/data`) and the seeder on a separate new database, connected with a login that is not a superuser.

- **Same structure:** every table and column in `prisma/schema.prisma`, with type and nullability, and every function in `src/lib/db/functions.ts`, with arguments and result, matches the database.
- **Seeder:** fills a new database; a second run adds nothing and keeps edits made in the dashboard.
- **Roles:** 75 parallel queries on a few shared connections never mix up people; visitors see published rows only, also through relations; submissions and admins stay out of reach; each admin role can change only what it may.
- **SQL functions:** submit, list, change status, refuse without permission; functions without a result.
- **Failures:** PostgreSQL code and message are passed on, also when a check fails only at COMMIT, and then nothing is saved.
- **Connection:** encrypted outside this computer, certificate check, unusable connection strings refused without repeating the password. **Dates** keep the same day both ways, and **times** stay the same moment although this database runs in Cairo time instead of UTC.

## 5. End-to-end tests (32) — `tests/e2e/e2e.py`

1. Home EN/AR, `lang`/`dir`, 8 faculty cards, 4 themes, new date and deadline, no old ones, the two main actions side by side
2. `/` redirects to a locale; unknown page → 404
3. *Sign in* at the top in EN, AR and on a phone; gone from the footer
4. All 8 faculty pages from the tab bar, EN + AR, correct theme counts, no placeholder text
5. Every internal link returns 200
6. Abstract: empty submit → error summary + field errors
7. Abstract: one faculty only; theme checkboxes follow the faculty, changing it clears them
8. Abstract: 250-word counter
9. Team: add/remove, single leader, leader reassignment, duplicate IDs
10. Language switch keeps form input (EN → AR)
11. Spam protection: submit within 2 s refused, nothing stored
12. Abstract saved with two themes (double-click → one record) and verified in PostgreSQL; tracking key shown once, stored as a hash
13. Arabic abstract saved (`locale = ar`), checkboxes on the right of their text
14. Joint project: themes follow the selected faculties, valid selections are kept
15. Joint project: multi-faculty, URL validation and normalisation, saved with both faculties and their themes
16. Anonymous API calls to private tables/functions → 401
17. Admin sign-in required; wrong password; non-admin account; export API 403
18. Public tracking: wrong key refused; key works; leader ID + WhatsApp works (Arabic); no PII on the page or in the URL
19. Reviewer: nothing without an assignment, no exports (UI + API), no settings/content/users/roles/reports/audit
20. Review workflow (joint project): Conference Admin assigns → reviewer sees masked contacts and evaluates → decision + team message → visible on the tracking page
21. Read-Only Admin: abstracts of the own faculty, projects and reports visible, contacts shown in joint projects and masked elsewhere, no changes, no exports
22. Conference Admin theme management reflected on the public site and form
23. Super Admin dashboard, search, filters, CSV + Excel export
24. Submission detail (team, leader, WhatsApp link, GitHub link)
25. Settings: word limit and open/closed apply immediately; deadline stored as 23:59 Cairo time
26. Banner upload to storage, shown on the faculty page
27. New reviewer with role, assigned and allowed faculties and a password set by the Super Admin: field error keeps the typed values, sign-in opens the dashboard directly, a change is forced only on request, current password required on *My account*; removed and added again, the new password replaces the old one, while a current admin keeps theirs
28. Access by faculty with eight projects of different faculties: an Engineering admin with Computers & IT and Physical Therapy sees Engineering's abstracts and projects and the joint projects with the two; nothing more by address, search, filter, page or export; adding and removing a faculty applies from the next request; deactivated account refused
29. Roles & permissions matrix, custom role create/edit/delete, audit log entries
30. Sessions: setup page 404, idle timeout with reason, sign out on all devices ends the other browser
31. Optional student accounts: off by default → enabled by Super Admin → e-mail code sign-in → linked submission listed in *My submissions*; admin e-mail refused
32. Phone, tablet and laptop: no horizontal overflow

Screenshots captured by this run are in `docs/screenshots/` (submissions in them are test data created by the suite).

## 6. Findings fixed during testing

| Finding | Fix |
|---|---|
| React Compiler lint: state updates inside effects (menus, form re-validation, theme reset) | Derived state during render; theme cleared in the faculty change handler; live errors computed with `useMemo` |
| Brand link and language switch had accessible names that did not match their visible text (axe `label-content-name-mismatch`) | Visible text is now the accessible name; extra description moved to `title` |
| Admin file inputs had no accessible label (axe `label`) | `aria-label` added |
| Admin sidebar background stopped at viewport height on long pages | Sidebar wrapper carries the background; sticky inner panel |
| `unzipper` (high) and `uuid` (moderate) advisories via ExcelJS | `overrides` to patched versions; ExcelJS loaded as an external server package (`serverExternalPackages`) |
| Admin forms lost everything the admin had typed when the server reported a validation error (React 19 resets forms after `action` submissions) | `ActionForm` now dispatches the server action from `onSubmit`; pending state passed by context |
| After a forced password change the "Continue" button never appeared (the panel refreshes and opens the requested page directly) | Behaviour kept (fewer clicks); test updated |
| Deferred integrity triggers and audit triggers ran as the signed-in user, who (by design) can no longer read submission tables | Trigger functions are `SECURITY DEFINER` with an empty `search_path` |
| Student sign-in looked up admin addresses with `ILIKE`, where `_` stands for any character: `adm_n@…` was taken for the admin `admin@…` and never got a code | The address is escaped before the lookup |
| On a new database, `prisma db push` creates the tables without Row Level Security, open to anyone with the public API key | `prisma.config.ts` contains no database address, so the command refuses to run; the structure comes from `supabase/migrations` only |
| Signed-in users kept rights on the role tables that Supabase gives by default. The access rules and the API kept them from being used | Migration `…000700` removes them; a test lists every right that may exist |
| Prisma's driver sends times without their time zone: in a database that is not set to UTC (Supabase's default), a deadline would have been stored two hours early | Every query and the seeder run in UTC; the tests use a database set to Cairo time |
| An unencoded `#` in the database password silently turned part of it into the host name | Such connection strings are refused with a message that says what to do |
| After creating an admin with a temporary password, the form jumped back to *invitation link* but still showed the password field: the next admin would have been invited by e-mail instead | The choice and the field are reset together; covered by the E2E test |
| 5 moderate `glob` advisories via ExcelJS → archiver (ExcelJS 4.4.0 is its latest release; npm's only fix was downgrading to 0.3.0) | 2026-12-20: ExcelJS replaced by write-excel-file, whose zip writer has no `glob`. Same workbook: two sheets, styled frozen header, filters, right-to-left for Arabic; compared cell by cell and opened in Excel; `tests/unit/export-xlsx.test.ts`. `npm audit`: 0 vulnerabilities. The `unzipper`/`uuid` overrides went with ExcelJS. |

## 7. How to re-run

```bash
npm run typecheck && npm run lint && npm test          # no external services needed
npm run test:db                                        # needs PostgreSQL 15+ server binaries (initdb/pg_ctl)
npm run test:e2e                                       # needs the above + Python 3 + Playwright + Google Chrome
```

See `tests/e2e/README.md` for details.
