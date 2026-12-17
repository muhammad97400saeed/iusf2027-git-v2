#!/usr/bin/env node
/**
 * Prepares a local end-to-end environment:
 *   - writes tests/e2e/.env.e2e with keys signed for the test shim
 *     (scripts/run-e2e.sh exports it; your own .env.local is left untouched)
 *   - creates test accounts: super admin, conference admin, reviewer,
 *     read-only admin and a signed-up non-admin
 * Usage: node tests/e2e/local-env.mjs
 */
import fs from "node:fs";
import pg from "pg";
import { signJwt, hashPassword } from "./supabase-shim.mjs";

// Not DATABASE_URL: that may be your real database, and this creates admins with public passwords.
const DATABASE_URL = process.env.TEST_DATABASE_URL ?? "postgres://postgres@127.0.0.1:54329/iusf_test";
const far = Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 365 * 5;
const anon = signJwt({ role: "anon", iss: "supabase-test-shim", iat: 0, exp: far });
const service = signJwt({ role: "service_role", iss: "supabase-test-shim", iat: 0, exp: far });

const target = process.argv[2] ?? "tests/e2e/.env.e2e";
fs.writeFileSync(
  target,
  [
    "# Local end-to-end test environment (test shim) — not for production",
    "NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321",
    `NEXT_PUBLIC_SUPABASE_ANON_KEY=${anon}`,
    `SUPABASE_SERVICE_ROLE_KEY=${service}`,
    `DATABASE_URL="${DATABASE_URL}"`,
    "NEXT_PUBLIC_SITE_URL=http://localhost:3000",
    "ADMIN_SETUP_TOKEN=e2e-setup-token-0123456789abcdef",
    "",
  ].join("\n"),
);

export const TEST_USERS = {
  super: { email: "admin@iusf.test", password: "SuperAdmin#2027", role: "super_admin", name: "Test Super Admin" },
  conf: { email: "conference@iusf.test", password: "ConfAdmin#2027", role: "conference_admin", name: "Test Conference Admin" },
  reviewer: { email: "reviewer@iusf.test", password: "Reviewer#2027", role: "reviewer", name: "Test Reviewer" },
  readonly: { email: "readonly@iusf.test", password: "ReadOnly#2027", role: "read_only", name: "Test Read-Only" },
  outsider: { email: "student@iusf.test", password: "Student#2027x", role: null, name: "Not An Admin" },
};

const client = new pg.Client({ connectionString: DATABASE_URL });
await client.connect();
for (const u of Object.values(TEST_USERS)) {
  const { rows } = await client.query(
    `insert into auth.users (email, encrypted_password, email_confirmed_at) values ($1, $2, now())
     on conflict (email) do update set encrypted_password = excluded.encrypted_password returning id`,
    [u.email, hashPassword(u.password)],
  );
  if (u.role) {
    await client.query(
      `insert into public.admin_users (user_id, email, full_name, role) values ($1, $2, $3, $4)
       on conflict (user_id) do update set role = excluded.role, is_active = true`,
      [rows[0].id, u.email, u.name, u.role],
    );
    // Computers & IT with every other faculty: joint projects of that faculty.
    // The "access by faculty" scenario narrows this in the browser.
    if (u.role !== "super_admin") {
      await client.query("update public.admin_users set assigned_faculty_id = (select id from public.faculties where slug = 'computers-it') where user_id = $1", [rows[0].id]);
      await client.query(
        `insert into public.admin_user_faculties (user_id, faculty_id) select $1, id from public.faculties where slug <> 'computers-it'
         on conflict (user_id, faculty_id) do nothing`,
        [rows[0].id],
      );
    }
  }
}
// The test sandbox has no access to iu.edu.eg, so the official logo URLs are
// cleared here and the text wordmark is shown instead (production keeps them).
await client.query("update public.site_settings set logo_url = null, logo_light_url = null where id = 1");
await client.end();
console.log(`Wrote ${target} and created test users:`, Object.values(TEST_USERS).map((u) => u.email).join(", "));
