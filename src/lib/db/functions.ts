import "server-only";
import { Prisma } from "@/generated/prisma/client";
import type { SubmissionStatus } from "@/lib/data/types";
import type { Db } from "./index";

/**
 * The Postgres functions (supabase/migrations) the website calls, with their
 * argument and return types. They contain the rules nobody may go around:
 * permission checks, validation, masking of contact data, the audit log. The
 * submission tables behind them cannot be reached with ordinary queries.
 * tests/db/prisma.test.ts compares this list with the database.
 */
export const FUNCTIONS = {
  // Server only (dbAsService)
  submit_abstract: { returns: "jsonb", args: { payload: "jsonb" } },
  submit_project: { returns: "jsonb", args: { payload: "jsonb" } },
  track_submission: {
    returns: "jsonb",
    args: { p_reference: "text", p_key: "text", p_student_id: "text", p_whatsapp: "text" },
  },
  check_rate_limit: { returns: "boolean", args: { p_key: "text", p_max: "integer", p_window_seconds: "integer" } },

  // Signed-in students
  student_my_submissions: { returns: "jsonb", args: {} },

  // Signed-in admins
  admin_my_permissions: { returns: "jsonb", args: {} },
  admin_record_sign_in: { returns: "void", args: {} },
  admin_password_changed: { returns: "void", args: {} },
  admin_log_event: { returns: "void", args: { p_action: "text", p_target: "text", p_details: "jsonb" } },
  admin_list_submissions: {
    returns: "jsonb",
    args: {
      p_type: "text",
      p_search: "text",
      p_faculty: "uuid",
      p_theme: "uuid",
      p_status: "submission_status",
      p_sort: "text",
      p_limit: "integer",
      p_offset: "integer",
      p_full: "boolean",
      p_scope: "text",
    },
  },
  admin_export_submissions: {
    returns: "jsonb",
    args: {
      p_type: "text",
      p_search: "text",
      p_faculty: "uuid",
      p_theme: "uuid",
      p_status: "submission_status",
      p_sort: "text",
    },
  },
  admin_get_submission: { returns: "jsonb", args: { p_type: "text", p_id: "uuid" } },
  admin_set_status: {
    returns: "integer",
    args: { p_type: "text", p_ids: "uuid[]", p_status: "submission_status", p_note: "text" },
  },
  admin_set_team_message: { returns: "boolean", args: { p_type: "text", p_id: "uuid", p_message: "text" } },
  admin_set_notes: { returns: "boolean", args: { p_type: "text", p_id: "uuid", p_notes: "text" } },
  admin_delete_submission: { returns: "boolean", args: { p_type: "text", p_id: "uuid" } },
  admin_reviewer_options: { returns: "jsonb", args: {} },
  admin_assign_reviewer: {
    returns: "integer",
    args: { p_type: "text", p_ids: "uuid[]", p_reviewer: "uuid", p_assign: "boolean" },
  },
  admin_save_review: {
    returns: "boolean",
    args: { p_type: "text", p_id: "uuid", p_recommendation: "text", p_score: "integer", p_comments: "text" },
  },
  admin_dashboard_stats: { returns: "jsonb", args: { p_days: "integer" } },
  admin_my_overview: { returns: "jsonb", args: {} },
  admin_reports: { returns: "jsonb", args: {} },
  admin_save_user: {
    returns: "boolean",
    args: {
      p_user: "uuid",
      p_email: "text",
      p_full_name: "text",
      p_role: "text",
      p_is_active: "boolean",
      p_assigned_faculty: "uuid",
      p_allowed_faculties: "uuid[]",
      p_must_change_password: "boolean",
    },
  },
  admin_audit_list: { returns: "jsonb", args: { p_limit: "integer", p_offset: "integer", p_action: "text" } },
} as const;

interface ArgTypes {
  text: string | null;
  uuid: string | null;
  "uuid[]": string[];
  integer: number | null;
  boolean: boolean;
  submission_status: SubmissionStatus | null;
  jsonb: object;
}
interface ReturnTypes {
  integer: number;
  boolean: boolean;
  jsonb: unknown;
  void: void;
}
type Functions = typeof FUNCTIONS;
type Args<F extends keyof Functions> = {
  -readonly [A in keyof Functions[F]["args"]]?: ArgTypes[Functions[F]["args"][A] & keyof ArgTypes];
};
type Returned<F extends keyof Functions> = ReturnTypes[Functions[F]["returns"]];

/**
 * Calls one of the functions above, e.g.
 * `callFunction(db, "admin_set_notes", { p_type: "abstract", p_id: id, p_notes: text })`.
 * Arguments that are left out keep the default declared in SQL.
 */
export async function callFunction<F extends keyof Functions>(db: Db, name: F, args: Args<F> = {}): Promise<Returned<F>> {
  const values = args as Record<string, unknown>;
  // Names come from the list above and every value is a bound parameter.
  const params = Object.entries<string>(FUNCTIONS[name].args)
    .filter(([arg]) => values[arg] !== undefined)
    .map(([arg, type]) => Prisma.sql`${Prisma.raw(arg)} => ${type === "jsonb" ? JSON.stringify(values[arg]) : values[arg]}`);
  const call = Prisma.sql`public.${Prisma.raw(name)}(${params.length ? Prisma.join(params) : Prisma.empty})`;

  if (FUNCTIONS[name].returns === "void") {
    await db.$executeRaw`select ${call}`;
    return undefined as Returned<F>;
  }
  const [row] = await db.$queryRaw<{ value: Returned<F> }[]>`select ${call} as value`;
  return row.value;
}
