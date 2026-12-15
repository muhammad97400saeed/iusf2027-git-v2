import { loadEnvConfig } from "@next/env";
import { defineConfig } from "prisma/config";

/**
 * Only for `npm run db:setup`: creates the tables, access rules and functions in
 * the database of DIRECT_URL by running supabase/setup-all-in-one.sql, the bundle
 * of supabase/migrations. Prisma sends the file as one command, so either all of
 * it is applied or nothing.
 */
if (!process.argv.includes("execute")) {
  // See prisma.config.ts: these commands would create tables without access rules.
  throw new Error("prisma/setup.config.ts is for `npm run db:setup` only, not for `prisma db push` or `prisma migrate`.");
}

loadEnvConfig(process.cwd());
const url = process.env.DIRECT_URL;
if (!url) throw new Error("DIRECT_URL is not set. Add it to .env.local (see .env.example).");
if (URL.canParse(url)) console.log(`Setting up ${new URL(url).host}${new URL(url).pathname}`);

export default defineConfig({ datasource: { url } });
