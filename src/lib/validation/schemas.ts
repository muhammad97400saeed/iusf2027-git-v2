import { z } from "zod";
import { countWords, normalizeGithubUrl, normalizePhone, normalizeSpace, normalizeUrl } from "./text";
import { TECHNICAL_MAX_MEMBERS, type FormSettings } from "@/lib/data/types";

/**
 * Shared validation for both submission forms. Runs in the browser for
 * instant feedback and again in the server action before anything is sent to
 * the database (which validates a third time in submit_abstract/submit_project).
 *
 * Errors are language-neutral codes (see dictionaries `errors.*`), keyed by
 * field path, e.g. { "members.1.student_id": "duplicate_student_id" }.
 */

export type ErrorCode =
  | "required"
  | "too_long"
  | "too_short"
  | "word_limit"
  | "invalid_phone"
  | "invalid_faculty"
  | "invalid_theme"
  | "invalid_student_id"
  | "duplicate_student_id"
  | "leader_required"
  | "single_leader"
  | "too_few"
  | "too_many"
  | "invalid_url"
  | "invalid_github"
  | "submissions_closed"
  | "deadline_passed"
  | "invalid_payload"
  | "rate_limited"
  | "rejected"
  | "server_error"
  | "reference_generation_failed"
  | "account_required"
  | "not_configured";

export type FieldErrors = Record<string, ErrorCode>;

export const STUDENT_ID_PATTERN = /^[A-Za-z0-9._/-]{2,30}$/;
export const PHONE_PATTERN = /^\+?[0-9]{8,15}$/;
export const GITHUB_PATTERN = /^https:\/\/(www\.)?github\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/i;
export const URL_PATTERN = /^https?:\/\/[^\s/$.?#][^\s]*$/i;
export const MIN_TEXT_WORDS = 10;

export interface MemberInput {
  key: string;
  student_id: string;
  full_name: string;
  is_leader: boolean;
}

interface BaseInput {
  idempotency_key: string;
  locale: "en" | "ar";
  group_name: string;
  theme_ids: string[];
  supervisor_name: string;
  whatsapp: string;
  members: MemberInput[];
}

export interface AbstractInput extends BaseInput {
  faculty_id: string;
  abstract: string;
}

export interface ProjectInput extends BaseInput {
  faculty_ids: string[];
  title: string;
  description: string;
  video_url: string;
  github_url: string;
}

/** Minimal theme shape needed to check that the themes fit the chosen faculties. */
export interface ThemeRef {
  id: string;
  faculty_id: string | null;
}

const uuid = z.string().regex(/^[0-9a-f-]{36}$/i, "invalid_payload");

const member = z.object({
  key: z.string().max(64).optional().default(""),
  student_id: z.string().max(200),
  full_name: z.string().max(500),
  is_leader: z.boolean(),
});

const base = {
  idempotency_key: uuid,
  locale: z.enum(["en", "ar"]),
  group_name: z.string().max(1000),
  theme_ids: z.array(z.string().max(64)).max(200),
  supervisor_name: z.string().max(1000),
  whatsapp: z.string().max(100),
  members: z.array(member).max(TECHNICAL_MAX_MEMBERS + 10),
};

const abstractShape = z.object({
  ...base,
  faculty_id: z.string().max(64),
  abstract: z.string().max(40000),
});

const projectShape = z.object({
  ...base,
  faculty_ids: z.array(z.string().max(64)).max(20),
  title: z.string().max(2000),
  description: z.string().max(40000),
  video_url: z.string().max(2000),
  github_url: z.string().max(2000),
});

function validateTeam(input: BaseInput, settings: FormSettings, errors: FieldErrors) {
  const group = normalizeSpace(input.group_name);
  if (group.length < 2) errors.group_name = "required";
  else if (group.length > 120) errors.group_name = "too_long";

  const supervisor = normalizeSpace(input.supervisor_name);
  if (supervisor.length < 2) errors.supervisor_name = "required";
  else if (supervisor.length > 120) errors.supervisor_name = "too_long";

  const phone = normalizePhone(input.whatsapp);
  if (!phone) errors.whatsapp = "required";
  else if (!PHONE_PATTERN.test(phone)) errors.whatsapp = "invalid_phone";

  const min = Math.max(1, settings.minTeamMembers);
  const max = Math.min(TECHNICAL_MAX_MEMBERS, settings.maxTeamMembers ?? TECHNICAL_MAX_MEMBERS);
  if (input.members.length < min) errors.members = "too_few";
  else if (input.members.length > max) errors.members = "too_many";

  const seen = new Map<string, number>();
  input.members.forEach((m, i) => {
    const sid = m.student_id.trim();
    if (!sid) errors[`members.${i}.student_id`] = "required";
    else if (!STUDENT_ID_PATTERN.test(sid)) errors[`members.${i}.student_id`] = "invalid_student_id";
    else {
      const k = sid.toLowerCase();
      if (seen.has(k)) {
        errors[`members.${i}.student_id`] = "duplicate_student_id";
        errors[`members.${seen.get(k)}.student_id`] = "duplicate_student_id";
      } else seen.set(k, i);
    }
    const name = normalizeSpace(m.full_name);
    if (name.length < 2) errors[`members.${i}.full_name`] = "required";
    else if (name.length > 120) errors[`members.${i}.full_name`] = "too_long";
  });

  if (!errors.members && input.members.length > 0) {
    const leaders = input.members.filter((m) => m.is_leader).length;
    if (leaders === 0) errors.members = "leader_required";
    else if (leaders > 1) errors.members = "single_leader";
  }
}

/** At least one theme, none twice, each a theme of one of the chosen faculties. */
function validateThemes(ids: string[], facultyIds: string[], themes: ThemeRef[]): ErrorCode | null {
  if (ids.length === 0) return "required";
  const allowed = new Set(themes.filter((t) => t.faculty_id !== null && facultyIds.includes(t.faculty_id)).map((t) => t.id));
  return new Set(ids).size === ids.length && ids.every((id) => allowed.has(id)) ? null : "invalid_theme";
}

function validateWords(value: string, limit: number): ErrorCode | null {
  const n = countWords(value);
  if (n === 0) return "required";
  if (n < MIN_TEXT_WORDS) return "too_short";
  if (n > limit) return "word_limit";
  return null;
}

export type ValidationResult<T> = { ok: true; data: T } | { ok: false; errors: FieldErrors };

export function validateAbstract(
  raw: unknown,
  settings: FormSettings,
  ctx: { facultyIds: string[]; themes: ThemeRef[] },
): ValidationResult<AbstractInput> {
  const parsed = abstractShape.safeParse(raw);
  if (!parsed.success) return { ok: false, errors: { form: "invalid_payload" } };
  const input = parsed.data as AbstractInput;
  const errors: FieldErrors = {};

  validateTeam(input, settings, errors);

  if (!input.faculty_id) errors.faculty_id = "required";
  else if (!ctx.facultyIds.includes(input.faculty_id)) errors.faculty_id = "invalid_faculty";

  const themeError = validateThemes(input.theme_ids, [input.faculty_id], ctx.themes);
  if (themeError) errors.theme_ids = themeError;

  const wordError = validateWords(input.abstract, settings.abstractWordLimit);
  if (wordError) errors.abstract = wordError;

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    data: {
      ...input,
      group_name: normalizeSpace(input.group_name),
      supervisor_name: normalizeSpace(input.supervisor_name),
      whatsapp: normalizePhone(input.whatsapp),
      abstract: input.abstract.trim(),
      members: input.members.map((m) => ({ ...m, student_id: m.student_id.trim(), full_name: normalizeSpace(m.full_name) })),
    },
  };
}

export function validateProject(
  raw: unknown,
  settings: FormSettings,
  ctx: { facultyIds: string[]; themes: ThemeRef[] },
): ValidationResult<ProjectInput> {
  const parsed = projectShape.safeParse(raw);
  if (!parsed.success) return { ok: false, errors: { form: "invalid_payload" } };
  const input = parsed.data as ProjectInput;
  const errors: FieldErrors = {};

  validateTeam(input, settings, errors);

  const faculties = input.faculty_ids;
  if (faculties.length === 0) errors.faculty_ids = "required";
  else if (new Set(faculties).size !== faculties.length || faculties.some((id) => !ctx.facultyIds.includes(id))) {
    errors.faculty_ids = "invalid_faculty";
  }

  const themeError = validateThemes(input.theme_ids, faculties, ctx.themes);
  if (themeError) errors.theme_ids = themeError;

  const title = normalizeSpace(input.title);
  if (title.length < 3) errors.title = "required";
  else if (title.length > 200) errors.title = "too_long";

  const wordError = validateWords(input.description, settings.projectWordLimit);
  if (wordError) errors.description = wordError;

  const video = input.video_url.trim() ? normalizeUrl(input.video_url) : "";
  if (!video && settings.requireVideoUrl) errors.video_url = "required";
  else if (video && (!URL_PATTERN.test(video) || video.length > 500)) errors.video_url = "invalid_url";

  const github = input.github_url.trim() ? normalizeGithubUrl(input.github_url) : "";
  if (!github && settings.requireGithubUrl) errors.github_url = "required";
  else if (github && !GITHUB_PATTERN.test(github)) errors.github_url = "invalid_github";

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    data: {
      ...input,
      group_name: normalizeSpace(input.group_name),
      supervisor_name: normalizeSpace(input.supervisor_name),
      whatsapp: normalizePhone(input.whatsapp),
      title,
      description: input.description.trim(),
      video_url: video,
      github_url: github,
      members: input.members.map((m) => ({ ...m, student_id: m.student_id.trim(), full_name: normalizeSpace(m.full_name) })),
    },
  };
}
