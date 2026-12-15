"use server";

import { dbAsService } from "@/lib/db";
import { dbError } from "@/lib/db/errors";
import { callFunction } from "@/lib/db/functions";
import { databaseUrl } from "@/lib/env";
import { clientIp, overLimit } from "@/lib/security";
import type { SubmissionStatus } from "@/lib/data/types";

export interface TrackedSubmission {
  type: "abstract" | "project";
  reference_code: string;
  status: SubmissionStatus;
  submitted_at: string;
  updated_at: string;
  group_name: string;
  title: string | null;
  team_message: string | null;
  member_count: number;
  theme: { title_en: string; title_ar: string };
  faculties: { name_en: string; name_ar: string }[];
  timeline: { status: SubmissionStatus; at: string }[];
}

export type TrackError =
  | "invalid_reference"
  | "missing_proof"
  | "not_found"
  | "too_many_attempts"
  | "tracking_disabled"
  | "rate_limited"
  | "not_configured";

export type TrackResult = { ok: true; submission: TrackedSubmission } | { ok: false; error: TrackError; ts: number };

const REF = /^IUSF27-[AP]-[0-9A-Z]{6}$/;

/**
 * Public status lookup. POST only (server action), never in the URL.
 * Proof is either the tracking key from the confirmation page, or the team
 * leader's student ID together with the WhatsApp number used in the form.
 * Limits: 30 checks per network per 10 minutes; 8 failures per reference per
 * hour (enforced in the database).
 */
export async function trackSubmission(_prev: TrackResult | null, form: FormData): Promise<TrackResult> {
  const fail = (error: TrackError): TrackResult => ({ ok: false, error, ts: Date.now() });
  const reference = String(form.get("reference") ?? "").trim().toUpperCase().replace(/\s+/g, "").slice(0, 20);
  const method = form.get("method") === "leader" ? "leader" : "key";
  const key = String(form.get("key") ?? "").trim().slice(0, 40);
  const studentId = String(form.get("student_id") ?? "").trim().slice(0, 40);
  const whatsapp = String(form.get("whatsapp") ?? "").trim().slice(0, 40);
  if (String(form.get("website") ?? "") !== "") return fail("not_found"); // honeypot

  if (!REF.test(reference)) return fail("invalid_reference");
  if (method === "key" ? key.replace(/[^A-Za-z0-9]/g, "").length !== 12 : !studentId || whatsapp.replace(/\D/g, "").length < 8) {
    return fail("missing_proof");
  }
  if (!databaseUrl()) return fail("not_configured");
  if (await overLimit("track", [await clientIp()], 30, 600)) return fail("rate_limited");

  let result: { ok: boolean; code?: string } & TrackedSubmission;
  try {
    result = (await callFunction(dbAsService(), "track_submission", {
      p_reference: reference,
      p_key: method === "key" ? key : null,
      p_student_id: method === "leader" ? studentId : null,
      p_whatsapp: method === "leader" ? whatsapp : null,
    })) as typeof result;
  } catch (e) {
    dbError("track", e);
    return fail("not_found");
  }
  if (!result.ok) {
    const code = result.code as TrackError;
    return fail(["invalid_reference", "too_many_attempts", "tracking_disabled"].includes(code) ? code : "not_found");
  }
  const { ok: _ok, ...submission } = result;
  void _ok;
  return { ok: true, submission: submission as TrackedSubmission };
}
