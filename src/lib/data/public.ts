import "server-only";
import { cache } from "react";
import { createPublicClient } from "@/lib/supabase/public";
import { isSupabaseConfigured } from "@/lib/env";
import {
  FALLBACK_SETTINGS,
  type CommitteeMember,
  type ContentBlock,
  type Faculty,
  type SiteSettings,
  type Theme,
} from "./types";

/**
 * Public, RLS-filtered reads (published rows only). Wrapped in React cache()
 * so a page and its layout share one query per request.
 */

export const getSettings = cache(async (): Promise<SiteSettings> => {
  if (!isSupabaseConfigured()) return FALLBACK_SETTINGS;
  const { data, error } = await createPublicClient().from("site_settings").select("*").eq("id", 1).maybeSingle();
  if (error) throw new Error(`Could not load settings: ${error.message}`);
  if (!data) return FALLBACK_SETTINGS;
  return { ...FALLBACK_SETTINGS, ...data, social_links: Array.isArray(data.social_links) ? data.social_links : [] };
});

export const getFaculties = cache(async (): Promise<Faculty[]> => {
  if (!isSupabaseConfigured()) return [];
  const { data, error } = await createPublicClient()
    .from("faculties")
    .select("*")
    .order("sort_order", { ascending: true })
    .order("name_en", { ascending: true });
  if (error) throw new Error(`Could not load faculties: ${error.message}`);
  return (data ?? []) as Faculty[];
});

export const getThemes = cache(async (): Promise<Theme[]> => {
  if (!isSupabaseConfigured()) return [];
  const { data, error } = await createPublicClient()
    .from("themes")
    .select("id, faculty_id, title_en, title_ar, description_en, description_ar, areas_en, areas_ar, sort_order, is_published, needs_review, review_note, source_ref")
    .order("sort_order", { ascending: true });
  if (error) throw new Error(`Could not load themes: ${error.message}`);
  return (data ?? []) as Theme[];
});

export const getContent = cache(async (): Promise<Record<string, ContentBlock>> => {
  if (!isSupabaseConfigured()) return {};
  const { data, error } = await createPublicClient().from("content_blocks").select("*");
  if (error) throw new Error(`Could not load content: ${error.message}`);
  return Object.fromEntries((data ?? []).map((b: ContentBlock) => [b.key, b]));
});

export const getCommittee = cache(async (): Promise<CommitteeMember[]> => {
  if (!isSupabaseConfigured()) return [];
  const { data, error } = await createPublicClient()
    .from("committee_members")
    .select("*")
    .order("sort_order", { ascending: true });
  if (error) throw new Error(`Could not load committee: ${error.message}`);
  return (data ?? []) as CommitteeMember[];
});

export async function getFacultyBySlug(slug: string): Promise<Faculty | null> {
  const faculties = await getFaculties();
  return faculties.find((f) => f.slug === slug) ?? null;
}

export function themesFor(themes: Theme[], facultyId: string | null): Theme[] {
  return themes.filter((t) => t.faculty_id === facultyId).sort((a, b) => a.sort_order - b.sort_order);
}
