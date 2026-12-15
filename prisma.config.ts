import { loadEnvConfig } from "@next/env";
import { defineConfig } from "prisma/config";

// The Prisma CLI does not read .env files. Load .env.local the way Next.js does;
// variables already set in the shell win.
loadEnvConfig(process.cwd());

/**
 * There is no `datasource.url` here on purpose: without it, `prisma db push` and
 * `prisma migrate` refuse to run. They would create the tables without Row Level
 * Security, open to anyone who has the public API key. The structure of the
 * database comes from supabase/migrations only: `npm run db:setup` runs those
 * files (prisma/setup.config.ts, docs/ARCHITECTURE.md §5).
 *
 * `prisma generate` needs no database, and the seeder connects with DATABASE_URL.
 */
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    seed: "tsx prisma/seed.ts",
  },
});
