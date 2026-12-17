"use server";

import { revalidatePath } from "next/cache";
import { guardAction } from "@/lib/auth/admin";
import type { Db } from "@/lib/db";
import { dbError } from "@/lib/db/errors";
import { callFunction } from "@/lib/db/functions";
import { createServiceClient } from "@/lib/supabase/admin";
import { getDictionary } from "@/lib/i18n";
import { env } from "@/lib/env";
import { checkPassword } from "@/lib/auth/password";
import { done, failed, localeOf, str, type ActionState } from "@/lib/action-state";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

const UUID = /^[0-9a-f-]{36}$/i;

/** Role, assigned faculty and allowed faculties from the form, or the fields that are wrong. */
async function readAccess(db: Db, form: FormData, message: string) {
  const role = str(form, "role", 60);
  const assigned = str(form, "assigned_faculty", 64) || null;
  // A Super Admin sees every faculty, so no list is kept for one. For everybody else the
  // list holds the other faculties: the assigned one is already part of the rule.
  const allowed = role === "super_admin" ? [] : [...new Set(form.getAll("allowed_faculties").map(String))].filter((id) => id !== assigned);
  const ids = [...new Set([...allowed, ...(assigned ? [assigned] : [])])];
  const errors: Record<string, string> = {};
  if ((await db.adminRole.count({ where: { key: role } })) === 0) errors.role = message;
  if (!ids.every((id) => UUID.test(id)) || (await db.faculty.count({ where: { id: { in: ids } } })) !== ids.length) {
    errors.allowed_faculties = message;
  }
  return { access: { p_role: role, p_assigned_faculty: assigned, p_allowed_faculties: allowed }, errors };
}

function problem(t: ReturnType<typeof getDictionary>["admin"], e: unknown) {
  const { code, message } = dbError("users", e);
  if (/own access/.test(message)) return t.users.notSelf;
  if (/last active super_admin/.test(message)) return t.users.lastSuperAdmin;
  if (code === "42501") return t.errors.forbidden;
  return code === "22023" ? t.errors.validation : t.errors.generic;
}

export async function createAdmin(_prev: ActionState, form: FormData): Promise<ActionState> {
  const locale = localeOf(form);
  const t = getDictionary(locale).admin;
  const guard = await guardAction("users.manage");
  if (!guard.ok) return failed(t.errors.forbidden);
  const service = createServiceClient();
  if (!service) return failed(t.users.serviceKeyMissing);

  const email = str(form, "email", 320).toLowerCase();
  const fullName = str(form, "full_name", 200);
  const mode = str(form, "mode") === "password" ? "password" : "invite";
  const password = String(form.get("password") ?? "");
  const { access, errors } = await readAccess(guard.db, form, t.errors.validation);
  if (!EMAIL.test(email)) errors.email = t.errors.validation;
  if (mode === "password") {
    const problem = checkPassword(password, password, email);
    if (problem) errors.password = t.users.passwordHint;
  }
  if (Object.keys(errors).length) return failed(t.errors.validation, errors);

  let userId: string | null = null;
  let isNew = false;
  if (mode === "invite") {
    const invited = await service.auth.admin.inviteUserByEmail(email, {
      data: { full_name: fullName },
      redirectTo: `${env.siteUrl}/auth/callback?next=${encodeURIComponent(`/${locale}/admin/reset-password`)}`,
    });
    userId = invited.data.user?.id ?? null;
    isNew = Boolean(userId);
    if (!userId && !/already|exists|registered/i.test(invited.error?.message ?? "")) {
      return failed(t.users.inviteFailed);
    }
  } else {
    const created = await service.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });
    userId = created.data.user?.id ?? null;
    isNew = Boolean(userId);
  }
  if (!userId) {
    // Existing account: find it and grant access instead of failing.
    for (let page = 1; page <= 20 && !userId; page++) {
      const list = await service.auth.admin.listUsers({ page, perPage: 200 });
      const users = list.data?.users ?? [];
      userId = users.find((u) => u.email?.toLowerCase() === email)?.id ?? null;
      if (users.length < 200) break;
    }
    if (!userId) return failed(t.errors.generic);
  }

  // Runs as the signed-in super admin: the database checks the right again.
  let setPassword = false;
  try {
    // Somebody whose access was removed earlier still has an account: the password given now
    // replaces the old one. A current admin keeps theirs.
    setPassword = mode === "password" && !isNew && (await guard.db.adminUser.count({ where: { user_id: userId } })) === 0;
    await callFunction(guard.db, "admin_save_user", {
      p_user: userId,
      p_email: email,
      p_full_name: fullName || null,
      p_is_active: true,
      // The password given here stays valid; "Require a new password" asks for a change.
      p_must_change_password: false,
      ...access,
    });
  } catch (e) {
    return failed(problem(t, e));
  }
  revalidatePath(`/${locale}/admin/users`);
  if (setPassword) {
    const { error } = await service.auth.admin.updateUserById(userId, { password, email_confirm: true });
    return error ? failed(t.users.passwordNotSet) : done(t.users.created, { created: true });
  }
  return done(!isNew ? t.users.exists : mode === "invite" ? t.users.invited : t.users.created, { created: true });
}

export async function updateAdmin(_prev: ActionState, form: FormData): Promise<ActionState> {
  const locale = localeOf(form);
  const t = getDictionary(locale).admin;
  const guard = await guardAction("users.manage");
  if (!guard.ok) return failed(t.errors.forbidden);
  const userId = str(form, "user_id", 64);
  const intent = str(form, "intent");
  const self = userId === guard.admin.user_id;
  if (self && ["remove", "deactivate"].includes(intent)) return failed(t.users.notSelf);
  if (!UUID.test(userId)) return failed(t.errors.validation);

  try {
    const target = await guard.db.adminUser.findUnique({ where: { user_id: userId }, include: { allowed_faculties: true } });
    if (!target) return failed(t.errors.generic);

    if (intent === "reset") {
      const { error } = await guard.supabase.auth.resetPasswordForEmail(target.email, {
        redirectTo: `${env.siteUrl}/auth/callback?next=${encodeURIComponent(`/${locale}/admin/reset-password`)}`,
      });
      return error ? failed(t.errors.generic) : done(t.users.resetSent);
    }

    if (intent === "remove") {
      await guard.db.adminUser.deleteMany({ where: { user_id: userId } });
    } else if (intent === "save") {
      const profile = { p_user: userId, p_email: target.email, p_full_name: str(form, "full_name", 200) || null };
      if (self) {
        // Only the name: nobody changes their own access (the database refuses it too).
        await callFunction(guard.db, "admin_save_user", {
          ...profile,
          p_role: target.role,
          p_is_active: target.is_active,
          p_assigned_faculty: target.assigned_faculty_id,
          p_allowed_faculties: target.allowed_faculties.map((f) => f.faculty_id),
        });
      } else {
        const { access, errors } = await readAccess(guard.db, form, t.errors.validation);
        if (Object.keys(errors).length) return failed(t.errors.validation, errors);
        await callFunction(guard.db, "admin_save_user", { ...profile, p_is_active: str(form, "status") === "active", ...access });
      }
    } else {
      if (!["activate", "deactivate", "require_change"].includes(intent)) return failed(t.errors.validation);
      const data = intent === "require_change" ? { must_change_password: true } : { is_active: intent === "activate" };
      await guard.db.adminUser.updateMany({ where: { user_id: userId }, data });
    }
  } catch (e) {
    return failed(problem(t, e));
  }
  // Changed, deactivated or removed admins lose access on their next request: every
  // page, action and database function re-checks admin_users.
  revalidatePath(`/${locale}/admin/users`);
  return done(intent === "require_change" ? t.users.requireChangeSet : t.users.updated);
}
