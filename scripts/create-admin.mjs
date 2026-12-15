#!/usr/bin/env node
/**
 * Creates (or promotes) an admin account. Use it once to create the first
 * super admin after deploying; later admins can be added from the dashboard.
 *
 *   node --env-file=.env.local scripts/create-admin.mjs \
 *     --email you@university.edu.eg --password 'a-strong-password' \
 *     --name "Your Name" --role super_admin
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in the
 * environment. Roles: super_admin | conference_admin | reviewer | read_only
 * (or any custom role created on the Roles & permissions page).
 */
import { createClient } from "@supabase/supabase-js";
import { parseArgs } from "node:util";

const { values } = parseArgs({
  options: {
    email: { type: "string" },
    password: { type: "string" },
    name: { type: "string", default: "" },
    role: { type: "string", default: "super_admin" },
  },
});

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY. Run with --env-file=.env.local");
  process.exit(1);
}
if (!values.email || !values.password || values.password.length < 12) {
  console.error("Usage: --email <email> --password <at least 12 characters> [--name <name>] [--role super_admin|conference_admin|reviewer|read_only]");
  process.exit(1);
}
if (!/^[a-z][a-z0-9_]{1,40}$/.test(values.role)) {
  console.error("Role must be a role key such as super_admin, conference_admin, reviewer or read_only");
  process.exit(1);
}

const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const email = values.email.trim().toLowerCase();

let userId;
const created = await supabase.auth.admin.createUser({
  email,
  password: values.password,
  email_confirm: true,
  user_metadata: { full_name: values.name },
});
if (created.data?.user) {
  userId = created.data.user.id;
  console.log(`Created auth user ${email}`);
} else {
  const { data, error } = await supabase.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (error) throw error;
  userId = data.users.find((u) => u.email?.toLowerCase() === email)?.id;
  if (!userId) {
    console.error("Could not create or find the user:", created.error?.message);
    process.exit(1);
  }
  console.log(`User ${email} already exists — granting access (password unchanged).`);
}

const { error } = await supabase
  .from("admin_users")
  .upsert({ user_id: userId, email, full_name: values.name || null, role: values.role, is_active: true }, { onConflict: "user_id" });
if (error) {
  console.error("Could not save the admin role:", error.message);
  process.exit(1);
}
console.log(`✔ ${email} is now ${values.role}. Sign in at <your-site>/en/admin/login`);
