"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { Prisma } from "@/generated/prisma/client";
import { guardAction } from "@/lib/auth/admin";
import { dbError, type DbError } from "@/lib/db/errors";
import { getDictionary } from "@/lib/i18n";
import { FACULTY_ICONS } from "@/lib/data/types";
import { fromCairoLocalInput, toDbDate } from "@/lib/format";
import { bool, done, failed, int, lines, localeOf, optStr, str, type ActionState } from "@/lib/action-state";

const UUID = /^[0-9a-f-]{36}$/i;
const MAX_UPLOAD = 5 * 1024 * 1024;
const IMAGE_TYPES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };
const BUCKET = "public-media";

function refreshSite() {
  revalidatePath("/", "layout");
}

function dbMessage(t: ReturnType<typeof getDictionary>["admin"], error: DbError) {
  if (error.code === "42501") return t.errors.forbidden;
  if (error.code === "23505") return `${t.errors.validation} (${error.message})`;
  if (error.code === "23514" || error.code?.startsWith("22")) return t.errors.validation;
  return t.errors.generic;
}

// ------------------------------------------------------------------ faculties
function facultyFields(form: FormData) {
  const icon = str(form, "icon");
  return {
    slug: str(form, "slug", 60).toLowerCase(),
    name_en: str(form, "name_en", 200),
    name_ar: str(form, "name_ar", 200),
    short_name_en: optStr(form, "short_name_en", 60),
    short_name_ar: optStr(form, "short_name_ar", 60),
    intro_en: str(form, "intro_en", 2000),
    intro_ar: str(form, "intro_ar", 2000),
    description_en: str(form, "description_en"),
    description_ar: str(form, "description_ar"),
    participation_en: str(form, "participation_en"),
    participation_ar: str(form, "participation_ar"),
    dean_name_en: optStr(form, "dean_name_en", 200),
    dean_name_ar: optStr(form, "dean_name_ar", 200),
    icon: (FACULTY_ICONS as string[]).includes(icon) ? icon : "book",
    sort_order: int(form, "sort_order"),
    is_published: bool(form, "is_published"),
  };
}

function validateFaculty(f: ReturnType<typeof facultyFields>, t: ReturnType<typeof getDictionary>["admin"]) {
  const errors: Record<string, string> = {};
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(f.slug)) errors.slug = t.faculties.fields.slugHint;
  if (f.name_en.length < 2) errors.name_en = t.errors.validation;
  if (f.name_ar.length < 2) errors.name_ar = t.errors.validation;
  return errors;
}

export async function saveFaculty(_prev: ActionState, form: FormData): Promise<ActionState> {
  const locale = localeOf(form);
  const t = getDictionary(locale).admin;
  const guard = await guardAction("faculties.manage");
  if (!guard.ok) return failed(t.errors.forbidden);
  const id = str(form, "id");
  const fields = facultyFields(form);
  const errors = validateFaculty(fields, t);
  if (Object.keys(errors).length) return failed(t.errors.validation, errors);
  try {
    await guard.db.faculty.updateMany({ where: { id }, data: fields });
  } catch (e) {
    return failed(dbMessage(t, dbError("faculties", e)));
  }
  refreshSite();
  return done(t.faculties.saved);
}

export async function createFaculty(_prev: ActionState, form: FormData): Promise<ActionState> {
  const locale = localeOf(form);
  const t = getDictionary(locale).admin;
  const guard = await guardAction("faculties.manage");
  if (!guard.ok) return failed(t.errors.forbidden);
  const fields = facultyFields(form);
  const errors = validateFaculty(fields, t);
  if (Object.keys(errors).length) return failed(t.errors.validation, errors);
  let faculty: { id: string };
  try {
    faculty = await guard.db.faculty.create({ data: fields, select: { id: true } });
  } catch (e) {
    return failed(dbMessage(t, dbError("faculties", e)));
  }
  refreshSite();
  redirect(`/${locale}/admin/faculties/${faculty.id}`);
}

export async function deleteFaculty(_prev: ActionState, form: FormData): Promise<ActionState> {
  const locale = localeOf(form);
  const t = getDictionary(locale).admin;
  const guard = await guardAction("faculties.manage");
  if (!guard.ok) return failed(t.errors.forbidden);
  const id = str(form, "id");
  try {
    const { count } = await guard.db.faculty.deleteMany({ where: { id } });
    if (!count) return failed(t.errors.forbidden);
  } catch (e) {
    const error = dbError("faculties", e);
    return failed(error.code === "23503" ? t.faculties.deleteBlocked : dbMessage(t, error));
  }
  refreshSite();
  redirect(`/${locale}/admin/faculties`);
}

/**
 * Moves a faculty one place up or down, then numbers all faculties 1…n in the
 * order the website shows them (sort_order, then English name).
 */
export async function moveFaculty(_prev: ActionState, form: FormData): Promise<ActionState> {
  const locale = localeOf(form);
  const t = getDictionary(locale).admin;
  const guard = await guardAction("faculties.manage");
  if (!guard.ok) return failed(t.errors.forbidden);
  const id = str(form, "id");
  const direction = str(form, "direction");
  if (!UUID.test(id) || (direction !== "up" && direction !== "down")) return failed(t.errors.validation);
  try {
    const order = await guard.db.faculty.findMany({
      select: { id: true, sort_order: true },
      orderBy: [{ sort_order: "asc" }, { name_en: "asc" }],
    });
    const from = order.findIndex((f) => f.id === id);
    if (from === -1) return failed(t.errors.forbidden);
    const to = direction === "up" ? from - 1 : from + 1;
    if (to < 0 || to >= order.length) return done(t.faculties.orderSaved);
    [order[from], order[to]] = [order[to], order[from]];
    const changes = order.filter((f, i) => f.sort_order !== i + 1).length;
    // One statement, so the faculties are never left half renumbered. It runs
    // as the admin: Row Level Security allows it only with faculties.manage.
    const ids = order.map((f) => f.id);
    const count = await guard.db.$executeRaw`
      update public.faculties f
         set sort_order = v.ord::int
        from unnest(${ids}::uuid[]) with ordinality as v(id, ord)
       where f.id = v.id and f.sort_order is distinct from v.ord::int`;
    if (changes > 0 && count === 0) return failed(t.errors.forbidden);
  } catch (e) {
    return failed(dbMessage(t, dbError("faculties", e)));
  }
  refreshSite();
  return done(t.faculties.orderSaved);
}

async function uploadImage(
  supabase: Extract<Awaited<ReturnType<typeof guardAction>>, { ok: true }>["supabase"],
  file: File,
  folder: string,
) {
  const ext = IMAGE_TYPES[file.type];
  const path = `${folder}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
  const { error } = await supabase.storage
    .from(BUCKET)
    .upload(path, await file.arrayBuffer(), { contentType: file.type, upsert: false, cacheControl: "31536000" });
  if (error) throw error;
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

function checkFile(file: FormDataEntryValue | null, t: ReturnType<typeof getDictionary>["admin"]) {
  if (!(file instanceof File) || file.size === 0) return t.errors.uploadFailed;
  if (file.size > MAX_UPLOAD) return t.errors.fileTooLarge;
  if (!IMAGE_TYPES[file.type]) return t.errors.fileType;
  return null;
}

export async function uploadFacultyImage(_prev: ActionState, form: FormData): Promise<ActionState> {
  const locale = localeOf(form);
  const t = getDictionary(locale).admin;
  const guard = await guardAction("faculties.manage");
  if (!guard.ok) return failed(t.errors.forbidden);
  const id = str(form, "id");
  const column = str(form, "column") === "card_image_url" ? "card_image_url" : "banner_url";
  const file = form.get("file");
  const problem = checkFile(file, t);
  if (problem) return failed(problem);
  let url: string;
  try {
    url = await uploadImage(guard.supabase, file as File, `faculties/${id}`);
  } catch (e) {
    console.error("[upload]", e);
    return failed(t.errors.uploadFailed);
  }
  try {
    await guard.db.faculty.updateMany({ where: { id }, data: { [column]: url } });
  } catch (e) {
    return failed(dbMessage(t, dbError("faculties", e)));
  }
  refreshSite();
  return done(t.faculties.saved);
}

export async function removeFacultyImage(_prev: ActionState, form: FormData): Promise<ActionState> {
  const locale = localeOf(form);
  const t = getDictionary(locale).admin;
  const guard = await guardAction("faculties.manage");
  if (!guard.ok) return failed(t.errors.forbidden);
  const column = str(form, "column") === "card_image_url" ? "card_image_url" : "banner_url";
  try {
    await guard.db.faculty.updateMany({ where: { id: str(form, "id") }, data: { [column]: null } });
  } catch (e) {
    return failed(dbMessage(t, dbError("faculties", e)));
  }
  refreshSite();
  return done(t.faculties.saved);
}

// ------------------------------------------------------------------ themes
function themeFields(form: FormData) {
  return {
    title_en: str(form, "title_en", 400),
    title_ar: str(form, "title_ar", 400),
    description_en: optStr(form, "description_en", 5000),
    description_ar: optStr(form, "description_ar", 5000),
    areas_en: lines(form, "areas_en"),
    areas_ar: lines(form, "areas_ar"),
    sort_order: int(form, "sort_order"),
    is_published: bool(form, "is_published"),
    needs_review: bool(form, "needs_review"),
    review_note: optStr(form, "review_note", 1000),
  };
}

export async function saveTheme(_prev: ActionState, form: FormData): Promise<ActionState> {
  const locale = localeOf(form);
  const t = getDictionary(locale).admin;
  const guard = await guardAction("faculties.manage");
  if (!guard.ok) return failed(t.errors.forbidden);
  const fields = themeFields(form);
  if (fields.title_en.length < 2 || fields.title_ar.length < 2) {
    return failed(t.errors.validation, {
      ...(fields.title_en.length < 2 ? { title_en: t.errors.validation } : {}),
      ...(fields.title_ar.length < 2 ? { title_ar: t.errors.validation } : {}),
    });
  }
  const id = str(form, "id");
  const facultyId = str(form, "faculty_id");
  try {
    if (id) await guard.db.theme.updateMany({ where: { id }, data: fields });
    else await guard.db.theme.create({ data: { ...fields, faculty_id: UUID.test(facultyId) ? facultyId : null } });
  } catch (e) {
    return failed(dbMessage(t, dbError("themes", e)));
  }
  refreshSite();
  return id ? done(t.faculties.themes.saved) : done(t.faculties.themes.created, { created: true });
}

export async function deleteTheme(_prev: ActionState, form: FormData): Promise<ActionState> {
  const locale = localeOf(form);
  const t = getDictionary(locale).admin;
  const guard = await guardAction("faculties.manage");
  if (!guard.ok) return failed(t.errors.forbidden);
  try {
    const { count } = await guard.db.theme.deleteMany({ where: { id: str(form, "id") } });
    if (!count) return failed(t.errors.forbidden);
  } catch (e) {
    const error = dbError("themes", e);
    return failed(error.code === "23503" ? t.faculties.themes.deleteBlocked : dbMessage(t, error));
  }
  refreshSite();
  return done(t.faculties.themes.saved, { deleted: true });
}

// ------------------------------------------------------------------ content blocks
export async function saveContentBlock(_prev: ActionState, form: FormData): Promise<ActionState> {
  const locale = localeOf(form);
  const t = getDictionary(locale).admin;
  const guard = await guardAction("content.manage");
  if (!guard.ok) return failed(t.errors.forbidden);
  try {
    const { count } = await guard.db.contentBlock.updateMany({
      where: { key: str(form, "key", 100) },
      data: { value_en: str(form, "value_en"), value_ar: str(form, "value_ar") },
    });
    if (!count) return failed(t.errors.forbidden);
  } catch (e) {
    return failed(dbMessage(t, dbError("content", e)));
  }
  refreshSite();
  return done(t.content.saved);
}

// ------------------------------------------------------------------ committee
export async function saveCommitteeMember(_prev: ActionState, form: FormData): Promise<ActionState> {
  const locale = localeOf(form);
  const t = getDictionary(locale).admin;
  const guard = await guardAction("content.manage");
  if (!guard.ok) return failed(t.errors.forbidden);
  const fields = {
    group_key: str(form, "group_key") === "patron" ? "patron" : "committee",
    name_en: str(form, "name_en", 200),
    name_ar: str(form, "name_ar", 200),
    role_en: str(form, "role_en", 300),
    role_ar: str(form, "role_ar", 300),
    sort_order: int(form, "sort_order"),
    is_published: bool(form, "is_published"),
  };
  if (fields.name_en.length < 2 || fields.name_ar.length < 2) return failed(t.errors.validation);
  const id = str(form, "id");
  try {
    if (id) await guard.db.committeeMember.updateMany({ where: { id }, data: fields });
    else await guard.db.committeeMember.create({ data: fields });
  } catch (e) {
    return failed(dbMessage(t, dbError("committee", e)));
  }
  refreshSite();
  return done(t.committee.saved, { created: !id });
}

export async function deleteCommitteeMember(_prev: ActionState, form: FormData): Promise<ActionState> {
  const locale = localeOf(form);
  const t = getDictionary(locale).admin;
  const guard = await guardAction("content.manage");
  if (!guard.ok) return failed(t.errors.forbidden);
  try {
    await guard.db.committeeMember.deleteMany({ where: { id: str(form, "id") } });
  } catch (e) {
    return failed(dbMessage(t, dbError("committee", e)));
  }
  refreshSite();
  return done(t.committee.saved, { deleted: true });
}

// ------------------------------------------------------------------ settings
export async function saveSettings(_prev: ActionState, form: FormData): Promise<ActionState> {
  const locale = localeOf(form);
  const t = getDictionary(locale).admin;
  const guard = await guardAction("settings.manage");
  if (!guard.ok) return failed(t.errors.forbidden);

  const platforms = form.getAll("social_platform").map(String);
  const urls = form.getAll("social_url").map(String);
  const social_links = platforms
    .map((platform, i) => ({ platform: platform.trim().slice(0, 40), url: (urls[i] ?? "").trim().slice(0, 300) }))
    .filter((s) => s.platform && /^https?:\/\/\S+$/i.test(s.url));

  const maxTeamRaw = str(form, "max_team_members");
  const fields = {
    short_name: str(form, "short_name", 40) || "IUSF 2027",
    conference_name_en: str(form, "conference_name_en", 300),
    conference_name_ar: str(form, "conference_name_ar", 300),
    tagline_en: str(form, "tagline_en", 500),
    tagline_ar: str(form, "tagline_ar", 500),
    university_name_en: str(form, "university_name_en", 200),
    university_name_ar: str(form, "university_name_ar", 200),
    university_url: optStr(form, "university_url", 300),
    academic_year: optStr(form, "academic_year", 20),
    venue_en: optStr(form, "venue_en", 300),
    venue_ar: optStr(form, "venue_ar", 300),
    start_date: optStr(form, "start_date", 10),
    end_date: optStr(form, "end_date", 10),
    abstract_deadline: fromCairoLocalInput(str(form, "abstract_deadline", 20)),
    project_deadline: fromCairoLocalInput(str(form, "project_deadline", 20)),
    submissions_open: bool(form, "submissions_open"),
    abstract_word_limit: int(form, "abstract_word_limit", 250),
    project_word_limit: int(form, "project_word_limit", 250),
    min_team_members: int(form, "min_team_members", 1),
    max_team_members: maxTeamRaw === "" ? null : int(form, "max_team_members", 10),
    require_video_url: bool(form, "require_video_url"),
    require_github_url: bool(form, "require_github_url"),
    contact_email: optStr(form, "contact_email", 320),
    contact_phone: optStr(form, "contact_phone", 40),
    address_en: optStr(form, "address_en", 500),
    address_ar: optStr(form, "address_ar", 500),
    social_links,
    tracking_enabled: bool(form, "tracking_enabled"),
  };
  const errors: Record<string, string> = {};
  const update: Prisma.SiteSettingsUpdateManyMutationInput = {
    ...fields,
    start_date: fields.start_date && toDbDate(fields.start_date),
    end_date: fields.end_date && toDbDate(fields.end_date),
  };
  // Student-account mode is a Super Admin decision (the database enforces it too).
  if (guard.admin.permissions.includes("users.manage") && form.get("student_settings") === "1") {
    update.require_student_accounts = bool(form, "require_student_accounts");
    const domain = str(form, "student_email_domain", 100).toLowerCase().replace(/^@/, "");
    if (domain && !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain)) errors.student_email_domain = t.errors.validation;
    update.student_email_domain = domain || null;
  }
  if (fields.conference_name_en.length < 2) errors.conference_name_en = t.errors.validation;
  if (fields.conference_name_ar.length < 2) errors.conference_name_ar = t.errors.validation;
  if (fields.abstract_word_limit < 50 || fields.abstract_word_limit > 3000) errors.abstract_word_limit = t.errors.validation;
  if (fields.project_word_limit < 50 || fields.project_word_limit > 3000) errors.project_word_limit = t.errors.validation;
  if (fields.min_team_members < 1 || fields.min_team_members > 50) errors.min_team_members = t.errors.validation;
  if (fields.max_team_members !== null && (fields.max_team_members < fields.min_team_members || fields.max_team_members > 50)) {
    errors.max_team_members = t.errors.validation;
  }
  if (fields.university_url && !/^https?:\/\//i.test(fields.university_url)) errors.university_url = t.errors.validation;
  if (fields.contact_email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(fields.contact_email)) errors.contact_email = t.errors.validation;
  if (fields.start_date && !update.start_date) errors.start_date = t.errors.validation;
  if (fields.end_date && !update.end_date) errors.end_date = t.errors.validation;
  if (fields.start_date && fields.end_date && fields.end_date < fields.start_date) errors.end_date = t.errors.validation;
  if (Object.keys(errors).length) return failed(t.errors.validation, errors);

  try {
    const { count } = await guard.db.siteSettings.updateMany({ where: { id: 1 }, data: update });
    if (!count) return failed(t.errors.forbidden);
  } catch (e) {
    return failed(dbMessage(t, dbError("settings", e)));
  }
  refreshSite();
  return done(t.settings.saved);
}

export async function uploadLogo(_prev: ActionState, form: FormData): Promise<ActionState> {
  const locale = localeOf(form);
  const t = getDictionary(locale).admin;
  const guard = await guardAction("settings.manage");
  if (!guard.ok) return failed(t.errors.forbidden);
  const column = str(form, "column") === "logo_light_url" ? "logo_light_url" : "logo_url";
  let url: string | null = null;
  if (form.get("remove") !== "1") {
    const file = form.get("file");
    const problem = checkFile(file, t);
    if (problem) return failed(problem);
    try {
      url = await uploadImage(guard.supabase, file as File, "branding");
    } catch (e) {
      console.error("[upload]", e);
      return failed(t.errors.uploadFailed);
    }
  }
  try {
    await guard.db.siteSettings.updateMany({ where: { id: 1 }, data: { [column]: url } });
  } catch (e) {
    return failed(dbMessage(t, dbError("settings", e)));
  }
  refreshSite();
  return done(t.settings.saved);
}
