# End-to-end tests

`npm run test:e2e` (= `scripts/run-e2e.sh`) does the following on a fresh local database:

1. `scripts/local-postgres.sh start` — creates a throwaway PostgreSQL cluster in `/tmp/iusf-pgdata`, loads `tests/db/supabase-stub.sql` (Supabase roles, `auth`, `storage`), applies every file in `supabase/migrations/` and runs the Prisma seeder.
2. `node tests/e2e/local-env.mjs` — writes `tests/e2e/.env.e2e` (exported into the environment of the build/server, so your own `.env.local` is not touched) with keys signed for the test API, and creates five test accounts (the limited admins belong to Computers & IT and may share projects with every other faculty; one scenario narrows this):

   | Account | Password | Role |
   |---|---|---|
   | admin@iusf.test | SuperAdmin#2027 | super_admin |
   | conference@iusf.test | ConfAdmin#2027 | conference_admin |
   | reviewer@iusf.test | Reviewer#2027 | reviewer |
   | readonly@iusf.test | ReadOnly#2027 | read_only |
   | student@iusf.test | Student#2027x | (not an admin) |

3. `node tests/e2e/supabase-shim.mjs` — a small Supabase-compatible API (REST, Auth, Storage subset) on port 54321 that executes each request as its JWT role, like PostgREST, so Row Level Security is applied for real. Test use only.
4. `next build` + `next start` on port 3000.
5. `python3 tests/e2e/e2e.py` — 32 Playwright scenarios in Chrome; results in `tests/e2e/results.json`, screenshots in `docs/screenshots/`.
6. `python3 tests/e2e/a11y.py` — axe-core WCAG 2.1 A/AA scan.

Requirements: PostgreSQL 15+ server binaries (`initdb`, `pg_ctl`; on Ubuntu `apt install postgresql`), Python 3.10+, `pip install playwright`, Google Chrome at `/usr/bin/google-chrome` (or set `CHROME_PATH`).

The tests use the database in `TEST_DATABASE_URL` (default: the throwaway cluster above). They never use the `DATABASE_URL` of your `.env.local`.

Run a subset: `python3 tests/e2e/e2e.py t_project t_settings` (with the servers running).
