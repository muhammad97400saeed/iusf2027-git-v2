"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { guardAction } from "@/lib/auth/admin";
import { dbError } from "@/lib/db/errors";
import { callFunction } from "@/lib/db/functions";
import { getDictionary } from "@/lib/i18n";
import { format } from "@/lib/i18n/config";
import { RECOMMENDATIONS, SUBMISSION_STATUSES, type ReviewRecommendation, type SubmissionStatus } from "@/lib/data/types";
import { done, failed, int, localeOf, str, type ActionState } from "@/lib/action-state";

const UUID = /^[0-9a-f-]{36}$/i;
const typeOf = (form: FormData) => (str(form, "type") === "project" ? "project" : "abstract");
const idsOf = (form: FormData) => form.getAll("ids").map(String).filter((id) => UUID.test(id)).slice(0, 500);
const problem = (t: ReturnType<typeof getDictionary>["admin"], e: unknown) => {
  const { code, message } = dbError("submissions", e);
  if (/no access to this faculty/.test(message)) return t.submissions.reviewerNoAccess;
  return code === "42501" ? t.errors.forbidden : t.errors.generic;
};

export async function setStatus(_prev: ActionState, form: FormData): Promise<ActionState> {
  const locale = localeOf(form);
  const t = getDictionary(locale).admin;
  const guard = await guardAction("submissions.decide");
  if (!guard.ok) return failed(t.errors.forbidden);
  const ids = idsOf(form);
  const status = str(form, "status") as SubmissionStatus;
  if (!ids.length || !SUBMISSION_STATUSES.includes(status)) return failed(t.errors.validation);
  let updated: number;
  try {
    updated = await callFunction(guard.db, "admin_set_status", {
      p_type: typeOf(form),
      p_ids: ids,
      p_status: status,
      p_note: str(form, "note", 2000) || null,
    });
  } catch (e) {
    return failed(problem(t, e));
  }
  revalidatePath(`/${locale}/admin`, "layout");
  return ids.length === 1 && form.get("single") === "1"
    ? done(t.detail.statusSaved)
    : done(format(t.submissions.statusUpdated, { n: updated }));
}

export async function setNotes(_prev: ActionState, form: FormData): Promise<ActionState> {
  const locale = localeOf(form);
  const t = getDictionary(locale).admin;
  const guard = await guardAction("submissions.notes");
  if (!guard.ok) return failed(t.errors.forbidden);
  const id = str(form, "id");
  if (!UUID.test(id)) return failed(t.errors.validation);
  try {
    await callFunction(guard.db, "admin_set_notes", { p_type: typeOf(form), p_id: id, p_notes: str(form, "notes", 5000) });
  } catch (e) {
    return failed(problem(t, e));
  }
  revalidatePath(`/${locale}/admin`, "layout");
  return done(t.detail.notesSaved);
}

export async function setTeamMessage(_prev: ActionState, form: FormData): Promise<ActionState> {
  const locale = localeOf(form);
  const t = getDictionary(locale).admin;
  const guard = await guardAction("submissions.decide");
  if (!guard.ok) return failed(t.errors.forbidden);
  const id = str(form, "id");
  if (!UUID.test(id)) return failed(t.errors.validation);
  try {
    await callFunction(guard.db, "admin_set_team_message", { p_type: typeOf(form), p_id: id, p_message: str(form, "message", 2000) });
  } catch (e) {
    return failed(problem(t, e));
  }
  revalidatePath(`/${locale}/admin`, "layout");
  return done(t.detail.messageSaved);
}

/** Adds (or with intent=remove, removes) one reviewer on one or many submissions. */
export async function assignReviewer(_prev: ActionState, form: FormData): Promise<ActionState> {
  const locale = localeOf(form);
  const t = getDictionary(locale).admin;
  const guard = await guardAction("submissions.assign");
  if (!guard.ok) return failed(t.errors.forbidden);
  const ids = idsOf(form);
  const reviewer = str(form, "reviewer");
  const assign = str(form, "intent") !== "remove";
  if (!ids.length || !UUID.test(reviewer)) return failed(t.errors.validation, { reviewer: t.submissions.chooseReviewer });
  let changed: number;
  try {
    changed = await callFunction(guard.db, "admin_assign_reviewer", {
      p_type: typeOf(form),
      p_ids: ids,
      p_reviewer: reviewer,
      p_assign: assign,
    });
  } catch (e) {
    return failed(problem(t, e));
  }
  revalidatePath(`/${locale}/admin`, "layout");
  return done(format(assign ? t.submissions.assignedDone : t.submissions.unassignedDone, { n: changed }));
}

export async function saveReview(_prev: ActionState, form: FormData): Promise<ActionState> {
  const locale = localeOf(form);
  const t = getDictionary(locale).admin;
  const guard = await guardAction("submissions.review");
  if (!guard.ok) return failed(t.errors.forbidden);
  const id = str(form, "id");
  const recommendation = str(form, "recommendation") as ReviewRecommendation;
  const scoreRaw = str(form, "score");
  const score = scoreRaw === "" ? null : int(form, "score", -1);
  const errors: Record<string, string> = {};
  if (!RECOMMENDATIONS.includes(recommendation)) errors.recommendation = t.detail.recommendationRequired;
  if (score !== null && (score < 1 || score > 10)) errors.score = t.detail.scoreRange;
  if (!UUID.test(id) || Object.keys(errors).length) return failed(t.errors.validation, errors);
  try {
    await callFunction(guard.db, "admin_save_review", {
      p_type: typeOf(form),
      p_id: id,
      p_recommendation: recommendation,
      p_score: score,
      p_comments: str(form, "comments", 5000),
    });
  } catch (e) {
    return failed(problem(t, e));
  }
  revalidatePath(`/${locale}/admin`, "layout");
  return done(t.detail.reviewSaved);
}

export async function deleteSubmission(form: FormData) {
  const locale = localeOf(form);
  const guard = await guardAction("submissions.delete");
  const type = typeOf(form);
  const id = str(form, "id");
  if (guard.ok && UUID.test(id)) {
    try {
      await callFunction(guard.db, "admin_delete_submission", { p_type: type, p_id: id });
    } catch (e) {
      dbError("submissions", e);
    }
    revalidatePath(`/${locale}/admin`, "layout");
  }
  redirect(`/${locale}/admin/${type === "project" ? "projects" : "abstracts"}`);
}
