import "server-only";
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
 * Public, RLS-filtered reads (published rows only). Wrapped in React cache()
 * so a page and its layout share one query per request.
 */

export const getSettings = cache(async (): Promise<SiteSettings> => {
  if (!databaseUrl()) return FALLBACK_SETTINGS;
  const row = await dbAsAnon().siteSettings.findUnique({ where: { id: 1 } });
  if (!row) return FALLBACK_SETTINGS;
  return {
    ...row,
    start_date: fromDbDate(row.start_date),
    end_date: fromDbDate(row.end_date),
    abstract_deadline: row.abstract_deadline?.toISOString() ?? null,
    project_deadline: row.project_deadline?.toISOString() ?? null,
    social_links: Array.isArray(row.social_links) ? (row.social_links as unknown as SocialLink[]) : [],
  };
});

export const getFaculties = cache(async (): Promise<Faculty[]> => {
  if (!databaseUrl()) return [];
  const rows = await dbAsAnon().faculty.findMany({ orderBy: [{ sort_order: "asc" }, { name_en: "asc" }] });
  // Display order is fixed in code (src/lib/faculty-order.ts), not by sort_order.
  return sortForDisplay(rows as Faculty[]);
});

export const getThemes = cache(async (): Promise<Theme[]> => {
  if (!databaseUrl()) return [];
  return dbAsAnon().theme.findMany({ omit: { created_at: true, updated_at: true }, orderBy: { sort_order: "asc" } });
});

export const getContent = cache(async (): Promise<Record<string, ContentBlock>> => {
  if (!databaseUrl()) return {};
  const rows = await dbAsAnon().contentBlock.findMany();
  return Object.fromEntries(rows.map((b) => [b.key, b]));
});

export const getCommittee = cache(async (): Promise<CommitteeMember[]> => {
  if (!databaseUrl()) return [];
  const rows = await dbAsAnon().committeeMember.findMany({ orderBy: { sort_order: "asc" } });
  return rows as CommitteeMember[];
});

export async function getFacultyBySlug(slug: string): Promise<Faculty | null> {
  const faculties = await getFaculties();
  return faculties.find((f) => f.slug === slug) ?? null;
}

export function themesFor(themes: Theme[], facultyId: string | null): Theme[] {
  return themes.filter((t) => t.faculty_id === facultyId).sort((a, b) => a.sort_order - b.sort_order);
}
