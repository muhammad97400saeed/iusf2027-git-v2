/**
 * Loads the initial website content (settings, faculties, themes, committee,
 * homepage texts) into a new database, after the SQL migrations:
 *
 *   npm run db:seed
 *
 * Existing rows are never changed, so running it again is safe for everything
 * edited in the admin dashboard. It does bring back initial rows that were
 * deleted there.
 *
 * Admin accounts are not part of the seed: use `npm run admin:create`.
 */
import { createPrismaClient } from "../src/lib/db/client";
import { committeeMembers, contentBlocks, faculties, siteSettings, themes } from "./seed-data";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not set. Add it to .env.local (see .env.example).");
  const prisma = createPrismaClient(url);
  console.log(`Seeding ${new URL(url).host}${new URL(url).pathname}`);

  // One transaction: either everything is loaded or nothing is. In UTC, because
  // Prisma's driver sends times without their time zone.
  const skipDuplicates = true;
  const [, settings, ...rest] = await prisma.$transaction([
    prisma.$executeRaw`select set_config('TimeZone', 'UTC', true)`,
    prisma.siteSettings.createMany({ data: siteSettings, skipDuplicates }),
    prisma.faculty.createMany({ data: faculties, skipDuplicates }),
    prisma.theme.createMany({ data: themes, skipDuplicates }),
    prisma.committeeMember.createMany({ data: committeeMembers, skipDuplicates }),
    prisma.contentBlock.createMany({ data: contentBlocks, skipDuplicates }),
  ]);
  const [f, t, m, c] = rest.map((r) => r.count);
  console.log(`Added: settings ${settings.count}, faculties ${f}, themes ${t}, committee members ${m}, texts ${c}.`);
  console.log("Rows that already existed were left unchanged.");
  await prisma.$disconnect();
}

main().catch((e) => {
  // Prisma puts the actual reason on the last line of its message.
  console.error("Seeding failed:", e instanceof Error ? e.message.trim().split("\n").at(-1) : e);
  if (e?.code === "P2021") console.error("Apply the SQL files in supabase/migrations first: see DEPLOYMENT_GUIDE.md §5.");
  process.exit(1);
});
