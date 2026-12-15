"use server";

import { redirect } from "next/navigation";
import { dbAsService } from "@/lib/db";
import { createSessionClient } from "@/lib/supabase/server";
import { getSettings } from "@/lib/data/public";
import { getDictionary } from "@/lib/i18n";
import { format } from "@/lib/i18n/config";
import { env } from "@/lib/env";
import { clientIp, overLimit } from "@/lib/security";
import { done, failed, localeOf, str, type ActionState } from "@/lib/action-state";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const safeNext = (next: string, locale: string) =>
  new RegExp(`^/${locale}/(account|submit/(abstract|project))$`).test(next) ? next : `/${locale}/account`;

/**
 * Optional student accounts (only when a Super Admin turned them on):
 * e-mails a one-time sign-in link and 6-digit code. Admin accounts cannot
 * sign in this way, so a password is always needed for the dashboard.
 */
export async function requestStudentCode(_prev: ActionState, form: FormData): Promise<ActionState> {
  const locale = localeOf(form);
  const t = getDictionary(locale).account;
  const settings = await getSettings();
  if (!settings.require_student_accounts) return failed(t.disabled);

  const email = str(form, "email", 320).toLowerCase();
  if (!EMAIL.test(email)) return failed(t.invalidEmail, { email: t.invalidEmail });
  const domain = settings.student_email_domain;
  if (domain && !email.endsWith(`@${domain}`)) {
    const msg = format(t.wrongDomain, { domain });
    return failed(msg, { email: msg });
  }
  const ip = await clientIp();
  if ((await overLimit("otp", [ip, email], 5, 3600)) || (await overLimit("otp-ip", [ip], 30, 3600))) {
    return failed(t.rateLimited);
  }

  const admin = await dbAsService().adminUser.findFirst({
    // "insensitive" compares with ILIKE, where _ and % are wildcards: escape them.
    where: { email: { equals: email.replace(/[\\%_]/g, "\\$&"), mode: "insensitive" } },
    select: { user_id: true },
  });
  if (!admin) {
    const supabase = await createSessionClient();
    const next = safeNext(str(form, "next", 100), locale);
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: true, emailRedirectTo: `${env.siteUrl}/auth/callback?next=${encodeURIComponent(next)}` },
    });
    if (error && error.status === 429) return failed(t.rateLimited);
    if (error) console.error("[student] otp", error.message);
  }
  // Same answer whether or not a code was sent.
  return done(format(t.codeSent, { email }), { email });
}

export async function verifyStudentCode(_prev: ActionState, form: FormData): Promise<ActionState> {
  const locale = localeOf(form);
  const t = getDictionary(locale).account;
  const email = str(form, "email", 320).toLowerCase();
  const token = str(form, "code", 10).replace(/\s/g, "");
  if (!EMAIL.test(email) || !/^\d{6}$/.test(token)) return failed(t.invalidCode, { code: t.invalidCode });
  if (await overLimit("otp-verify", [await clientIp(), email], 10, 900)) return failed(t.rateLimited);
  const supabase = await createSessionClient();
  const { error } = await supabase.auth.verifyOtp({ email, token, type: "email" });
  if (error) return failed(t.invalidCode, { code: t.invalidCode });
  redirect(safeNext(str(form, "next", 100), locale));
}

export async function studentSignOut(form: FormData) {
  const locale = localeOf(form);
  const supabase = await createSessionClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect(`/${locale}`);
}
