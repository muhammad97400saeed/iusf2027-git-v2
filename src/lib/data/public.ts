import "server-only";
import { unstable_cache } from "next/cache";
import { cache } from "react";
import { dbAsAnon } from "@/lib/db";
import { databaseUrl } from "@/lib/env";
import { fromDbDate } from "@/lib/format";
import { sortForDisplay } from "@/lib/faculty-order";
import {
  FALLBACK_SETTINGS,
  type CommitteeMember,
  type ContentBlock,
  type Faculty,
  type SiteSettings,
  type SocialLink,
  type Theme,
} from "./types";

/**
 * Public, RLS-filtered reads (published rows only).
 *
 * Each read is kept in the Next.js data cache, shared by all visitors, so most
 * page views make no database query. The admin content actions expire the
 * cache (updateTag(PUBLIC_CONTENT_TAG)) after every save, so admin edits show
 * at once. React cache() on top lets a page and its layout share one read
 * per request.
 *
 * Cached values pass through JSON: Date columns come back as ISO strings.
 * The public types carry no Date fields; convert dates to strings before
 * returning them, as getSettings does.
 */

/** Tag on every cached public read; src/actions/admin/content.ts expires it. */
export const PUBLIC_CONTENT_TAG = "public-content";

/** Safety net for edits made outside the admin panel (e.g. the Supabase SQL editor). */
const REVALIDATE_SECONDS = 300;

/** Each deployment starts with an empty cache, so data shaped by older code is never served. */
const BUILD_KEY = process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA || "local";

function shared<T>(key: string, load: () => Promise<T>): () => Promise<T> {
  const cached = unstable_cache(load, ["public", key, BUILD_KEY], {
    tags: [PUBLIC_CONTENT_TAG],
    revalidate: REVALIDATE_SECONDS,
  });
  // The data cache exists only inside the Next.js server; scripts and the
  // database test-suite call the loaders directly.
  return () => (process.env.NEXT_RUNTIME ? cached() : load());
}

const loadSettings = shared("settings", async (): Promise<SiteSettings | null> => {
  const row = await dbAsAnon().siteSettings.findUnique({ where: { id: 1 } });
  if (!row) return null;
  return {
    ...row,
    start_date: fromDbDate(row.start_date),
    end_date: fromDbDate(row.end_date),
    abstract_deadline: row.abstract_deadline?.toISOString() ?? null,
    project_deadline: row.project_deadline?.toISOString() ?? null,
    social_links: Array.isArray(row.social_links) ? (row.social_links as unknown as SocialLink[]) : [],
  };
});

const loadFaculties = shared("faculties", async (): Promise<Faculty[]> => {
  const rows = await dbAsAnon().faculty.findMany({ orderBy: [{ sort_order: "asc" }, { name_en: "asc" }] });
  // Display order is fixed in code (src/lib/faculty-order.ts), not by sort_order.
  return sortForDisplay(rows as Faculty[]);
});

const loadThemes = shared("themes", async (): Promise<Theme[]> =>
  dbAsAnon().theme.findMany({ omit: { created_at: true, updated_at: true }, orderBy: { sort_order: "asc" } }),
);

const loadContent = shared("content", async (): Promise<Record<string, ContentBlock>> => {
  const rows = await dbAsAnon().contentBlock.findMany();
  return Object.fromEntries(rows.map((b) => [b.key, b]));
});

const loadCommittee = shared("committee", async (): Promise<CommitteeMember[]> => {
  const rows = await dbAsAnon().committeeMember.findMany({ orderBy: { sort_order: "asc" } });
  return rows as CommitteeMember[];
});

export const getSettings = cache(async (): Promise<SiteSettings> => {
  if (!databaseUrl()) return FALLBACK_SETTINGS;
  return (await loadSettings()) ?? FALLBACK_SETTINGS;
});

export const getFaculties = cache(async (): Promise<Faculty[]> => (databaseUrl() ? loadFaculties() : []));

export const getThemes = cache(async (): Promise<Theme[]> => (databaseUrl() ? loadThemes() : []));

export const getContent = cache(async (): Promise<Record<string, ContentBlock>> => (databaseUrl() ? loadContent() : {}));

export const getCommittee = cache(async (): Promise<CommitteeMember[]> => (databaseUrl() ? loadCommittee() : []));

export async function getFacultyBySlug(slug: string): Promise<Faculty | null> {
  const faculties = await getFaculties();
  return faculties.find((f) => f.slug === slug) ?? null;
}

export function themesFor(themes: Theme[], facultyId: string | null): Theme[] {
  return themes.filter((t) => t.faculty_id === facultyId).sort((a, b) => a.sort_order - b.sort_order);
}
