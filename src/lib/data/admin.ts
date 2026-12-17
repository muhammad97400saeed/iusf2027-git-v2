import "server-only";
import type { Db } from "@/lib/db";
import { dbError } from "@/lib/db/errors";
import { callFunction } from "@/lib/db/functions";
import type { ReviewRecommendation, SubmissionStatus, SubmissionTheme } from "./types";

export type SubmissionType = "abstract" | "project";

export interface ListFilters {
  search?: string;
  faculty?: string;
  theme?: string;
  status?: SubmissionStatus;
  sort?: "newest" | "oldest" | "group" | "status";
  scope?: "all" | "mine" | "unassigned";
  page?: number;
  pageSize?: number;
}

export interface SubmissionRow {
  id: string;
  type: SubmissionType;
  reference_code: string;
  status: SubmissionStatus;
  submitted_at: string;
  group_name: string;
  supervisor_name: string;
  whatsapp: string;
  word_count: number;
  locale: "en" | "ar";
  title?: string;
  video_url?: string | null;
  github_url?: string | null;
  faculties: { id: string; name_en: string; name_ar: string }[];
  themes: SubmissionTheme[];
  leader: { student_id: string; full_name: string } | null;
  member_count: number;
  members?: { student_id: string; full_name: string; is_leader: boolean }[] | null;
  text?: string | null;
  admin_notes?: string | null;
  team_message?: string | null;
  reviewers: { id: string; name: string }[];
  review_count: number;
  avg_score: number | null;
  my_recommendation: ReviewRecommendation | null;
}

export interface SubmissionDetail extends Omit<SubmissionRow, "reviewers" | "review_count" | "avg_score" | "my_recommendation"> {
  updated_at: string;
  contact_masked: boolean;
  team: { group_name: string; supervisor_name: string; whatsapp: string };
  members: { student_id: string; full_name: string; is_leader: boolean }[];
  history: { from_status: SubmissionStatus | null; to_status: SubmissionStatus; note: string | null; changed_at: string; changed_by: string | null }[];
  faculties: { id: string; name_en: string; name_ar: string; slug: string }[];
  assignments: { reviewer_id: string; name: string; email: string; assigned_at: string }[];
  reviews: {
    reviewer_id: string;
    reviewer: string;
    recommendation: ReviewRecommendation;
    score: number | null;
    comments: string | null;
    updated_at: string;
  }[];
  assigned_to_me: boolean;
}

export interface ReviewerOption {
  user_id: string;
  name: string;
  email: string;
  role: string;
  assigned_faculty_id: string | null;
  /** Allowed faculties (all of them for a Super Admin). */
  faculty_ids: string[];
  open: number;
}

const UUID = /^[0-9a-f-]{36}$/i;

export function cleanFilters(input: Record<string, string | string[] | undefined>): ListFilters {
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const status = one(input.status);
  const sort = one(input.sort);
  const scope = one(input.scope);
  const page = Math.max(1, Number.parseInt(one(input.page), 10) || 1);
  return {
    search: one(input.q).slice(0, 100) || undefined,
    faculty: UUID.test(one(input.faculty)) ? one(input.faculty) : undefined,
    theme: UUID.test(one(input.theme)) ? one(input.theme) : undefined,
    status: ["submitted", "under_review", "accepted", "rejected", "needs_revision"].includes(status)
      ? (status as SubmissionStatus)
      : undefined,
    sort: ["newest", "oldest", "group", "status"].includes(sort) ? (sort as ListFilters["sort"]) : "newest",
    scope: ["mine", "unassigned"].includes(scope) ? (scope as ListFilters["scope"]) : "all",
    page,
    pageSize: 25,
  };
}

export async function listSubmissions(
  db: Db,
  type: SubmissionType,
  f: ListFilters,
  opts: { full?: boolean; limit?: number; offset?: number } = {},
) {
  const pageSize = f.pageSize ?? 25;
  const data = await callFunction(db, "admin_list_submissions", {
    p_type: type,
    p_search: f.search ?? null,
    p_faculty: f.faculty ?? null,
    p_theme: f.theme ?? null,
    p_status: f.status ?? null,
    p_sort: f.sort ?? "newest",
    p_limit: opts.limit ?? pageSize,
    p_offset: opts.offset ?? ((f.page ?? 1) - 1) * pageSize,
    p_full: opts.full ?? false,
    p_scope: f.scope ?? "all",
  });
  return data as { total: number; rows: SubmissionRow[]; masked: boolean; scope: "all" | "mine" | "unassigned" };
}

/** Full export (permission submissions.export); recorded in the audit log by the database. */
export async function exportSubmissions(db: Db, type: SubmissionType, f: ListFilters) {
  const data = await callFunction(db, "admin_export_submissions", {
    p_type: type,
    p_search: f.search ?? null,
    p_faculty: f.faculty ?? null,
    p_theme: f.theme ?? null,
    p_status: f.status ?? null,
    p_sort: f.sort ?? "newest",
  });
  return data as { total: number; rows: SubmissionRow[]; masked: boolean };
}

export async function getReviewerOptions(db: Db): Promise<ReviewerOption[]> {
  try {
    return ((await callFunction(db, "admin_reviewer_options")) ?? []) as ReviewerOption[];
  } catch (e) {
    dbError("reviewer-options", e);
    return [];
  }
}

export async function getMyOverview(db: Db): Promise<{ assigned: number; reviewed: number; abstracts: number; projects: number }> {
  const none = { assigned: 0, reviewed: 0, abstracts: 0, projects: 0 };
  try {
    return ((await callFunction(db, "admin_my_overview")) ?? none) as typeof none;
  } catch (e) {
    dbError("my-overview", e);
    return none;
  }
}

export interface Reports {
  faculty_status: { faculty_id: string; name_en: string; name_ar: string; abstracts: Partial<Record<SubmissionStatus, number>>; projects: Partial<Record<SubmissionStatus, number>> }[];
  themes: { theme_id: string; title_en: string; title_ar: string; faculty_en: string | null; faculty_ar: string | null; is_conference: boolean; abstracts: number; projects: number }[];
  languages: { abstract: Record<string, number>; project: Record<string, number> };
  team_sizes: { size: number; teams: number }[];
  reviewers: { name: string; assigned: number; reviewed: number }[];
  recommendations: Partial<Record<ReviewRecommendation, number>>;
}

export async function getReports(db: Db) {
  return (await callFunction(db, "admin_reports")) as Reports;
}

export interface AuditEntry {
  id: number;
  actor_email: string | null;
  action: string;
  target: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

export async function getAudit(db: Db, page: number, action: string | null) {
  const data = await callFunction(db, "admin_audit_list", { p_limit: 50, p_offset: (page - 1) * 50, p_action: action });
  return data as { total: number; rows: AuditEntry[] };
}

export async function getSubmission(db: Db, type: SubmissionType, id: string) {
  if (!UUID.test(id)) return null;
  return (await callFunction(db, "admin_get_submission", { p_type: type, p_id: id })) as SubmissionDetail | null;
}

export interface DashboardStats {
  totals: {
    abstracts: number;
    projects: number;
    teams: number;
    students: number;
    faculties_participating: number;
    faculties_total: number;
    pending_review: number;
  };
  by_status: { abstract: Partial<Record<SubmissionStatus, number>>; project: Partial<Record<SubmissionStatus, number>> };
  by_faculty: { id: string; slug: string; name_en: string; name_ar: string; short_name_en: string | null; short_name_ar: string | null; abstracts: number; projects: number }[];
  daily: { day: string; abstracts: number; projects: number }[];
  recent: { type: SubmissionType; id: string; reference_code: string; group_name: string; status: SubmissionStatus; submitted_at: string; title: string | null }[];
  reviews: { assigned: number; reviewed: number };
}

export async function getDashboardStats(db: Db, days = 60) {
  return (await callFunction(db, "admin_dashboard_stats", { p_days: days })) as DashboardStats;
}
