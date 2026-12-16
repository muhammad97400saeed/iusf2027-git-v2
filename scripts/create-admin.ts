/**
 * Creates (or promotes) an admin account. Use it once to create the first
 * super admin after deploying; later admins can be added from the dashboard.
 *
 *   npm run admin:create -- \
 *     --email you@university.edu.eg --password 'a-strong-password' \
 *     --name "Your Name" --role super_admin
 *
 * Reads NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and DATABASE_URL
 * from .env.local. Roles: super_admin | conference_admin | reviewer | read_only
 * (or any custom role created on the Roles & permissions page).
 */
import { parseArgs } from "node:util";
import { createClient } from "@supabase/supabase-js";
import { PASSWORD_MIN_LENGTH } from "../src/lib/auth/password";
import { createPrismaClient } from "../src/lib/db/client";

const { values } = parseArgs({
  options: {
    email: { type: "string" },
    password: { type: "string" },
    name: { type: "string", default: "" },
    role: { type: "string", default: "super_admin" },
  },
});

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const databaseUrl = process.env.DATABASE_URL;
  if (!url || !key || !databaseUrl) {
    stop("Missing NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY or DATABASE_URL in .env.local");
  }
  if (!values.email || !values.password || values.password.length < PASSWORD_MIN_LENGTH) {
    stop(`Usage: --email <email> --password <at least ${PASSWORD_MIN_LENGTH} characters> [--name <name>] [--role super_admin|conference_admin|reviewer|read_only]`);
  }
  if (!/^[a-z][a-z0-9_]{1,40}$/.test(values.role)) {
    stop("Role must be a role key such as super_admin, conference_admin, reviewer or read_only");
  }

  // The account itself belongs to Supabase Auth.
  const supabase = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const email = values.email.trim().toLowerCase();
  let userId: string | undefined;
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
    if (!userId) stop(`Could not create or find the user: ${created.error?.message}`);
    console.log(`User ${email} already exists — granting access (password unchanged).`);
  }

  const prisma = createPrismaClient(databaseUrl);
  const profile = { email, full_name: values.name || null, role: values.role, is_active: true };
  try {
    await prisma.adminUser.upsert({ where: { user_id: userId }, create: { user_id: userId, ...profile }, update: profile });
  } catch (e) {
    // Prisma puts the actual reason on the last line of its message.
    stop(`Could not save the admin role: ${(e as Error).message.trim().split("\n").at(-1)}`);
  }
  await prisma.$disconnect();
  console.log(`✔ ${email} is now ${values.role}. Sign in at <your-site>/en/admin/login`);
}

main().catch((e) => stop(e instanceof Error ? e.message : String(e)));
