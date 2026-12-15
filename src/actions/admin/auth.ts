"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { dbAsService, dbAsUser } from "@/lib/db";
import { dbError } from "@/lib/db/errors";
import { callFunction } from "@/lib/db/functions";
import { createSessionClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/admin";
import { getDictionary } from "@/lib/i18n";
import { format } from "@/lib/i18n/config";
import { env } from "@/lib/env";
import { checkPassword, type PasswordProblem } from "@/lib/auth/password";
import { ADMIN_SEEN_COOKIE, ADMIN_SINCE_COOKIE, maxSessionHours, sessionCookieOptions } from "@/lib/auth/session";
import { clientIp, overLimit, secretsMatch } from "@/lib/security";
import { setupAvailable } from "@/lib/auth/setup";
import { failed, done, localeOf, str, type ActionState } from "@/lib/action-state";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";

function safeNext(next: string, locale: string) {
  return /^\/(en|ar)\/admin(\/[A-Za-z0-9/_-]*)?$/.test(next) && next.startsWith(`/${locale}/`) ? next : `/${locale}/admin`;
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

function passwordMessage(problem: PasswordProblem, t: Dictionary["admin"]["reset"]) {
  return {
    too_short: t.tooShort,
    too_long: t.tooLong,
    too_simple: t.tooSimple,
    contains_email: t.containsEmail,
    mismatch: t.mismatch,
  }[problem];
}

async function startSessionClock() {
  const jar = await cookies();
  const now = String(Date.now());
  const opts = sessionCookieOptions(maxSessionHours() * 3600);
  jar.set(ADMIN_SINCE_COOKIE, now, opts);
  jar.set(ADMIN_SEEN_COOKIE, now, opts);
}

async function clearSessionClock() {
  const jar = await cookies();
  jar.delete(ADMIN_SINCE_COOKIE);
  jar.delete(ADMIN_SEEN_COOKIE);
}

/**
 * Account bookkeeping in the database, as the person themselves. It never stops
 * anyone from signing in or out: a failure is only logged (admin_log_event
 * refuses people who are not admins, for example).
 */
async function record(
  userId: string,
  name: "admin_record_sign_in" | "admin_password_changed" | "admin_log_event",
  args?: { p_action: "sign_out" | "sessions_revoked" },
) {
  try {
    await callFunction(dbAsUser(userId), name, args);
  } catch (e) {
    dbError("auth", e);
  }
}

export async function signIn(_prev: ActionState, form: FormData): Promise<ActionState> {
  const locale = localeOf(form);
  const t = getDictionary(locale).admin.login;
  const email = str(form, "email", 320).toLowerCase();
  const password = String(form.get("password") ?? "").slice(0, 200);
  if (!email || !password) return failed(t.invalid);

  // 10 attempts per 15 minutes per network + account, 50 per network.
  const ip = await clientIp();
  if ((await overLimit("login", [ip, email], 10, 900)) || (await overLimit("login-ip", [ip], 50, 900))) {
    return failed(t.rateLimited);
  }

  const supabase = await createSessionClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return failed(error.status === 429 ? t.rateLimited : t.invalid);

  await record(data.user.id, "admin_record_sign_in"); // no-op for non-admins
  await startSessionClock();
  redirect(safeNext(str(form, "next", 500), locale));
}

export async function signOut(form: FormData) {
  const locale = localeOf(form);
  const supabase = await createSessionClient();
  const { data } = await supabase.auth.getUser();
  if (data.user) await record(data.user.id, "admin_log_event", { p_action: "sign_out" });
  await supabase.auth.signOut({ scope: "local" });
  await clearSessionClock();
  redirect(`/${locale}/admin/login`);
}

/** Revokes every session of the signed-in user (all browsers and devices). */
export async function signOutEverywhere(form: FormData) {
  const locale = localeOf(form);
  const supabase = await createSessionClient();
  const { data } = await supabase.auth.getUser();
  if (data.user) await record(data.user.id, "admin_log_event", { p_action: "sessions_revoked" });
  await supabase.auth.signOut({ scope: "global" });
  await clearSessionClock();
  redirect(`/${locale}/admin/login?reason=signed_out`);
}

export async function requestPasswordReset(_prev: ActionState, form: FormData): Promise<ActionState> {
  const locale = localeOf(form);
  const t = getDictionary(locale).admin.forgot;
  const email = str(form, "email", 320).toLowerCase();
  if (EMAIL.test(email)) {
    const ip = await clientIp();
    const limited = (await overLimit("reset", [ip, email], 3, 3600)) || (await overLimit("reset-ip", [ip], 20, 3600));
    if (!limited) {
      const supabase = await createSessionClient();
      // Always answer the same way, whether or not the account exists.
      await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${env.siteUrl}/auth/callback?next=${encodeURIComponent(`/${locale}/admin/reset-password`)}`,
      });
    }
  }
  return done(t.sent);
}

/** Sets a new password from a recovery / invitation link session. */
export async function updatePassword(_prev: ActionState, form: FormData): Promise<ActionState> {
  const locale = localeOf(form);
  const t = getDictionary(locale).admin.reset;
  const password = String(form.get("password") ?? "");
  const confirm = String(form.get("confirm") ?? "");
  const supabase = await createSessionClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return failed(t.expired);
  const problem = checkPassword(password, confirm, data.user.email);
  if (problem) {
    const msg = passwordMessage(problem, t);
    return failed(msg, problem === "mismatch" ? { confirm: msg } : { password: msg });
  }
  const { error } = await supabase.auth.updateUser({ password });
  if (error) return failed(/reauth/i.test(error.code ?? error.message) ? getDictionary(locale).admin.account.reauth : t.failed);
  await record(data.user.id, "admin_password_changed");
  await startSessionClock();
  return done(t.done);
}

/** Account page: change password after confirming the current one; signs out other devices. */
export async function changePassword(_prev: ActionState, form: FormData): Promise<ActionState> {
  const locale = localeOf(form);
  const dict = getDictionary(locale).admin;
  const t = dict.reset;
  const supabase = await createSessionClient();
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user?.email) return failed(dict.errors.forbidden);

  const current = String(form.get("current") ?? "");
  const password = String(form.get("password") ?? "");
  const confirm = String(form.get("confirm") ?? "");
  if (await overLimit("change-password", [user.id], 5, 900)) return failed(dict.login.rateLimited);

  // Verify the current password with a throw-away client (no cookies touched).
  const verifier = createClient(env.supabaseUrl, env.supabaseAnonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const check = await verifier.auth.signInWithPassword({ email: user.email, password: current });
  if (check.error) return failed(dict.account.wrongCurrent, { current: dict.account.wrongCurrent });
  await verifier.auth.signOut({ scope: "local" });

  const problem = checkPassword(password, confirm, user.email);
  if (problem) {
    const msg = passwordMessage(problem, t);
    return failed(msg, problem === "mismatch" ? { confirm: msg } : { password: msg });
  }
  if (password === current) return failed(t.failed, { password: t.failed });

  const { error } = await supabase.auth.updateUser({ password });
  if (error) return failed(/reauth/i.test(error.code ?? error.message) ? dict.account.reauth : t.failed);
  await record(user.id, "admin_password_changed");
  await supabase.auth.signOut({ scope: "others" });
  return done(dict.account.changed);
}

// ---------------------------------------------------------------------------
// First Super Admin (one-time setup)
// ---------------------------------------------------------------------------

export async function setupSuperAdmin(_prev: ActionState, form: FormData): Promise<ActionState> {
  const locale = localeOf(form);
  const dict = getDictionary(locale).admin;
  const t = dict.setup;
  const token = process.env.ADMIN_SETUP_TOKEN ?? "";
  const ip = await clientIp();
  // Fail closed: if the limiter is unavailable, setup is refused.
  if (await overLimit("setup", [ip], 5, 3600, false)) return failed(dict.login.rateLimited);
  if (!(await setupAvailable())) return failed(t.alreadyDone);
  if (!secretsMatch(String(form.get("token") ?? ""), token)) return failed(t.badToken, { token: t.badToken });

  const email = str(form, "email", 320).toLowerCase();
  const fullName = str(form, "full_name", 200);
  const password = String(form.get("password") ?? "");
  const errors: Record<string, string> = {};
  if (!EMAIL.test(email)) errors.email = dict.errors.validation;
  if (fullName.length < 2) errors.full_name = dict.errors.validation;
  const problem = checkPassword(password, String(form.get("confirm") ?? ""), email);
  if (problem) {
    const msg = passwordMessage(problem, dict.reset);
    errors[problem === "mismatch" ? "confirm" : "password"] = msg;
  }
  if (Object.keys(errors).length) return failed(dict.errors.validation, errors);

  const service = createServiceClient()!;
  const created = await service.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: fullName },
  });
  if (!created.data.user) {
    const exists = /already|exists|registered/i.test(created.error?.message ?? "");
    return failed(exists ? t.exists : format(t.failed, { message: created.error?.message ?? "" }));
  }
  try {
    await dbAsService().adminUser.create({
      data: { user_id: created.data.user.id, email, full_name: fullName, role: "super_admin", is_active: true },
    });
  } catch (e) {
    return failed(format(t.failed, { message: dbError("setup", e).message }));
  }

  const supabase = await createSessionClient();
  const { data } = await supabase.auth.signInWithPassword({ email, password });
  if (data.user) await record(data.user.id, "admin_record_sign_in");
  await startSessionClock();
  redirect(`/${locale}/admin?welcome=1`);
}
