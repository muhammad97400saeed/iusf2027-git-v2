"use server";

import { createHash } from "node:crypto";
import { headers } from "next/headers";
import { createServiceClient } from "@/lib/supabase/admin";
import { createSessionClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env";
import { getFaculties, getSettings, getThemes } from "@/lib/data/public";
import { toFormSettings } from "@/lib/data/types";
import { isPast } from "@/lib/format";
import {
  validateAbstract,
  validateProject,
  type AbstractInput,
  type ErrorCode,
  type FieldErrors,
  type ProjectInput,
} from "@/lib/validation/schemas";

export type SubmitResult =
  | { ok: true; reference_code: string; duplicate: boolean; tracking_key: string | null; account_email: string | null }
  | { ok: false; errors: FieldErrors };

export interface SubmitMeta {
  /** Hidden field that people never fill in; bots usually do. */
  honeypot: string;
  /** Epoch ms when the form was first rendered. */
  startedAt: number;
  /** The page was rendered for a signed-in student. */
  withAccount?: boolean;
}

const RATE_LIMIT = { max: 8, windowSeconds: 600 };
const MIN_FILL_MS = 2000;

const fail = (code: ErrorCode, field = "form"): SubmitResult => ({ ok: false, errors: { [field]: code } });

async function clientKey(kind: string): Promise<string> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  return `submit:${kind}:${createHash("sha256").update(ip).digest("hex").slice(0, 32)}`;
}

async function prepare(kind: "abstract" | "project", meta: SubmitMeta) {
  if (!isSupabaseConfigured()) return { error: fail("not_configured") } as const;
  const service = createServiceClient();
  if (!service) return { error: fail("not_configured") } as const;

  if (typeof meta?.honeypot !== "string" || meta.honeypot.trim() !== "") return { error: fail("rejected") } as const;
  if (typeof meta.startedAt !== "number" || Date.now() - meta.startedAt < MIN_FILL_MS) {
    return { error: fail("rejected") } as const;
  }

  const [settings, faculties, themes] = await Promise.all([getSettings(), getFaculties(), getThemes()]);
  const deadline = kind === "abstract" ? settings.abstract_deadline : settings.project_deadline ?? settings.abstract_deadline;
  if (!settings.submissions_open) return { error: fail("submissions_closed") } as const;
  if (isPast(deadline)) return { error: fail("deadline_passed") } as const;

  // Optional student accounts: link the submission to the signed-in student;
  // when a Super Admin made accounts mandatory, refuse anonymous submissions.
  let account: { id: string; email: string | null } | null = null;
  if (settings.require_student_accounts || meta.withAccount) {
    const { data } = await (await createSessionClient()).auth.getUser();
    if (data.user) account = { id: data.user.id, email: data.user.email ?? null };
  }
  if (settings.require_student_accounts && !account) return { error: fail("account_required") } as const;

  return {
    service,
    settings,
    account,
    ctx: { facultyIds: faculties.map((f) => f.id), themes: themes.map((t) => ({ id: t.id, faculty_id: t.faculty_id })) },
  } as const;
}

async function rateLimited(service: NonNullable<ReturnType<typeof createServiceClient>>, kind: string) {
  const { data, error } = await service.rpc("check_rate_limit", {
    p_key: await clientKey(kind),
    p_max: RATE_LIMIT.max,
    p_window_seconds: RATE_LIMIT.windowSeconds,
  });
  if (error) {
    console.error("[submit] rate limit check failed", error.message);
    return false; // fail open: never block real students because of the limiter
  }
  return data === false;
}

type DbResult = {
  ok: boolean;
  field?: string;
  code?: ErrorCode;
  reference_code?: string;
  duplicate?: boolean;
  tracking_key?: string | null;
};

function toResult(data: DbResult | null, error: { message: string } | null, accountEmail: string | null): SubmitResult {
  if (error || !data) {
    console.error("[submit] database error", error?.message);
    return fail("server_error");
  }
  if (!data.ok) return fail(data.code ?? "server_error", data.field ?? "form");
  return {
    ok: true,
    reference_code: data.reference_code!,
    duplicate: Boolean(data.duplicate),
    tracking_key: data.tracking_key ?? null,
    account_email: accountEmail,
  };
}

function memberPayload(members: AbstractInput["members"]) {
  return members.map(({ student_id, full_name, is_leader }) => ({ student_id, full_name, is_leader }));
}

export async function submitAbstract(input: unknown, meta: SubmitMeta): Promise<SubmitResult> {
  const prep = await prepare("abstract", meta);
  if ("error" in prep) return prep.error as SubmitResult;

  const result = validateAbstract(input, toFormSettings(prep.settings), prep.ctx);
  if (!result.ok) return result;
  if (await rateLimited(prep.service, "abstract")) return fail("rate_limited");

  const d: AbstractInput = result.data;
  const { data, error } = await prep.service.rpc("submit_abstract", {
    payload: {
      idempotency_key: d.idempotency_key,
      locale: d.locale,
      group_name: d.group_name,
      faculty_id: d.faculty_id,
      theme_id: d.theme_id,
      abstract: d.abstract,
      supervisor_name: d.supervisor_name,
      whatsapp: d.whatsapp,
      members: memberPayload(d.members),
      submitted_by: prep.account?.id ?? null,
    },
  });
  return toResult(data as DbResult | null, error, prep.account?.email ?? null);
}

export async function submitProject(input: unknown, meta: SubmitMeta): Promise<SubmitResult> {
  const prep = await prepare("project", meta);
  if ("error" in prep) return prep.error as SubmitResult;

  const result = validateProject(input, toFormSettings(prep.settings), prep.ctx);
  if (!result.ok) return result;
  if (await rateLimited(prep.service, "project")) return fail("rate_limited");

  const d: ProjectInput = result.data;
  const { data, error } = await prep.service.rpc("submit_project", {
    payload: {
      idempotency_key: d.idempotency_key,
      locale: d.locale,
      group_name: d.group_name,
      faculty_ids: d.faculty_ids,
      theme_id: d.theme_id,
      title: d.title,
      description: d.description,
      video_url: d.video_url,
      github_url: d.github_url,
      supervisor_name: d.supervisor_name,
      whatsapp: d.whatsapp,
      members: memberPayload(d.members),
      submitted_by: prep.account?.id ?? null,
    },
  });
  return toResult(data as DbResult | null, error, prep.account?.email ?? null);
}
