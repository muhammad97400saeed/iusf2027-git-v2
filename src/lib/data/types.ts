export type SubmissionStatus = "submitted" | "under_review" | "accepted" | "rejected" | "needs_revision";
export const SUBMISSION_STATUSES: SubmissionStatus[] = [
  "submitted",
  "under_review",
  "accepted",
  "rejected",
  "needs_revision",
];

/** Role key from public.admin_roles. The four system roles always exist; Super Admins may add custom ones. */
export type AdminRole = string;
export const SYSTEM_ROLES = ["super_admin", "conference_admin", "reviewer", "read_only"] as const;
export type SystemRole = (typeof SYSTEM_ROLES)[number];

/** Permission keys from public.admin_permissions (kept in sync with migration 600). */
export const PERMISSIONS = [
  "submissions.view_all",
  "submissions.view_contact",
  "submissions.review",
  "submissions.assign",
  "submissions.decide",
  "submissions.notes",
  "submissions.export",
  "submissions.delete",
  "faculties.manage",
  "content.manage",
  "settings.manage",
  "reports.view",
  "users.manage",
  "audit.view",
] as const;
export type Permission = (typeof PERMISSIONS)[number];
/** Only the Super Admin role can hold these. */
export const RESERVED_PERMISSIONS: Permission[] = ["users.manage", "audit.view"];
export const isPermission = (v: string): v is Permission => (PERMISSIONS as readonly string[]).includes(v);

export interface AdminRoleRow {
  key: string;
  name_en: string;
  name_ar: string;
  description_en: string;
  description_ar: string;
  is_system: boolean;
  sort_order: number;
}

export type ReviewRecommendation = "accept" | "minor_revision" | "major_revision" | "reject";
export const RECOMMENDATIONS: ReviewRecommendation[] = ["accept", "minor_revision", "major_revision", "reject"];

export type FacultyIcon =
  | "cpu"
  | "cog"
  | "activity"
  | "tooth"
  | "pill"
  | "heart-pulse"
  | "briefcase"
  | "palette"
  | "book"
  | "flask"
  | "globe"
  | "users";
export const FACULTY_ICONS: FacultyIcon[] = [
  "cpu",
  "cog",
  "activity",
  "tooth",
  "pill",
  "heart-pulse",
  "briefcase",
  "palette",
  "book",
  "flask",
  "globe",
  "users",
];

export interface Faculty {
  id: string;
  slug: string;
  name_en: string;
  name_ar: string;
  short_name_en: string | null;
  short_name_ar: string | null;
  intro_en: string;
  intro_ar: string;
  description_en: string;
  description_ar: string;
  participation_en: string;
  participation_ar: string;
  dean_name_en: string | null;
  dean_name_ar: string | null;
  icon: FacultyIcon;
  banner_url: string | null;
  card_image_url: string | null;
  sort_order: number;
  is_published: boolean;
}

export interface Theme {
  id: string;
  faculty_id: string | null;
  title_en: string;
  title_ar: string;
  description_en: string | null;
  description_ar: string | null;
  areas_en: string[];
  areas_ar: string[];
  sort_order: number;
  is_published: boolean;
  needs_review: boolean;
  review_note: string | null;
  source_ref: string | null;
}

/** A theme of a submission, as the submission functions of the database return it. */
export interface SubmissionTheme {
  id: string;
  title_en: string;
  title_ar: string;
  /** True only for older submissions: conference themes can no longer be chosen. */
  is_conference: boolean;
  faculty_id: string | null;
  faculty_en: string | null;
  faculty_ar: string | null;
}

export interface SocialLink {
  platform: string;
  url: string;
}

export interface SiteSettings {
  short_name: string;
  conference_name_en: string;
  conference_name_ar: string;
  tagline_en: string;
  tagline_ar: string;
  university_name_en: string;
  university_name_ar: string;
  university_url: string | null;
  academic_year: string | null;
  start_date: string | null;
  end_date: string | null;
  abstract_deadline: string | null;
  project_deadline: string | null;
  submissions_open: boolean;
  abstract_word_limit: number;
  project_word_limit: number;
  min_team_members: number;
  max_team_members: number | null;
  require_video_url: boolean;
  require_github_url: boolean;
  venue_en: string | null;
  venue_ar: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  address_en: string | null;
  address_ar: string | null;
  social_links: SocialLink[];
  logo_url: string | null;
  logo_light_url: string | null;
  require_student_accounts: boolean;
  tracking_enabled: boolean;
  student_email_domain: string | null;
}

export interface ContentBlock {
  key: string;
  group_name: string;
  label: string;
  help_text: string | null;
  value_en: string;
  value_ar: string;
  multiline: boolean;
  sort_order: number;
}

export interface CommitteeMember {
  id: string;
  group_key: "patron" | "committee";
  name_en: string;
  name_ar: string;
  role_en: string;
  role_ar: string;
  sort_order: number;
  is_published: boolean;
}

/** Settings subset the submission forms need in the browser. */
export interface FormSettings {
  abstractWordLimit: number;
  projectWordLimit: number;
  minTeamMembers: number;
  maxTeamMembers: number | null;
  requireVideoUrl: boolean;
  requireGithubUrl: boolean;
}

export const TECHNICAL_MAX_MEMBERS = 50;

export function toFormSettings(s: SiteSettings): FormSettings {
  return {
    abstractWordLimit: s.abstract_word_limit,
    projectWordLimit: s.project_word_limit,
    minTeamMembers: s.min_team_members,
    maxTeamMembers: s.max_team_members,
    // Always required in the project form, whatever site_settings.require_*_url says.
    requireVideoUrl: true,
    requireGithubUrl: true,
  };
}

/** Defaults used only if the settings row cannot be loaded. */
export const FALLBACK_SETTINGS: SiteSettings = {
  short_name: "IUSF 2027",
  conference_name_en: "Innovation University Student Forum",
  conference_name_ar: "منتدى جامعة الابتكار الطلابي",
  tagline_en: "Connecting Ideas to Inspire Innovation and Drive Sustainability.",
  tagline_ar: "نربط الأفكار لنُلهم الابتكار ونقود الاستدامة.",
  university_name_en: "Innovation University",
  university_name_ar: "جامعة الابتكار",
  university_url: "https://iu.edu.eg",
  academic_year: "2026/2027",
  start_date: "2027-04-20",
  end_date: "2027-04-20",
  abstract_deadline: "2027-03-20T21:59:59Z",
  project_deadline: null,
  submissions_open: true,
  abstract_word_limit: 250,
  project_word_limit: 250,
  min_team_members: 1,
  max_team_members: null,
  require_video_url: false,
  require_github_url: false,
  venue_en: null,
  venue_ar: null,
  contact_email: null,
  contact_phone: null,
  address_en: null,
  address_ar: null,
  social_links: [],
  logo_url: null,
  logo_light_url: null,
  require_student_accounts: false,
  tracking_enabled: true,
  student_email_domain: null,
};
