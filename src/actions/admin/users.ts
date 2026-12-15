"use server";

import { revalidatePath } from "next/cache";
import type { Prisma } from "@/generated/prisma/client";
import { guardAction } from "@/lib/auth/admin";
import type { Db } from "@/lib/db";
import { dbError } from "@/lib/db/errors";
import { createServiceClient } from "@/lib/supabase/admin";
import { getDictionary } from "@/lib/i18n";
import { env } from "@/lib/env";
import { checkPassword } from "@/lib/auth/password";
import { done, failed, localeOf, str, type ActionState } from "@/lib/action-state";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

async function roleExists(db: Db, key: string) {
  return (await db.adminRole.count({ where: { key } })) > 0;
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
  const role = str(form, "role", 60);
  const errors: Record<string, string> = {};
  if (!EMAIL.test(email)) errors.email = t.errors.validation;
  if (!(await roleExists(guard.db, role))) errors.role = t.errors.validation;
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

  // Written as the signed-in super admin, so RLS stays the gatekeeper.
  const profile = {
    email,
    full_name: fullName || null,
    role,
    is_active: true,
    created_by: guard.admin.user_id,
    must_change_password: mode === "password" && isNew,
  };
  try {
    await guard.db.adminUser.upsert({ where: { user_id: userId }, create: { user_id: userId, ...profile }, update: profile });
  } catch (e) {
    return failed(dbError("users", e).code === "42501" ? t.errors.forbidden : t.errors.generic);
  }
  revalidatePath(`/${locale}/admin/users`);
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
  if (self && ["remove", "deactivate", "role"].includes(intent)) return failed(t.users.notSelf);

  try {
    const target = await guard.db.adminUser.findUnique({ where: { user_id: userId }, select: { email: true } });
    if (!target) return failed(t.errors.generic);

    if (intent === "reset") {
      const { error } = await guard.supabase.auth.resetPasswordForEmail(target.email, {
        redirectTo: `${env.siteUrl}/auth/callback?next=${encodeURIComponent(`/${locale}/admin/reset-password`)}`,
      });
      return error ? failed(t.errors.generic) : done(t.users.resetSent);
    }

    if (intent === "remove") {
      await guard.db.adminUser.deleteMany({ where: { user_id: userId } });
    } else {
      const patch: Prisma.AdminUserUncheckedUpdateManyInput = {};
      if (intent === "role") {
        const role = str(form, "role", 60);
        if (!(await roleExists(guard.db, role))) return failed(t.errors.validation);
        patch.role = role;
      } else if (intent === "activate") patch.is_active = true;
      else if (intent === "deactivate") patch.is_active = false;
      else if (intent === "require_change") patch.must_change_password = true;
      else return failed(t.errors.validation);
      await guard.db.adminUser.updateMany({ where: { user_id: userId }, data: patch });
    }
  } catch (e) {
    const { message } = dbError("users", e);
    return failed(/last active super_admin/.test(message) ? t.users.lastSuperAdmin : t.errors.generic);
  }
  // Deactivated or removed admins lose access on their next request: every
  // page, action and database function re-checks admin_users.
  revalidatePath(`/${locale}/admin/users`);
  return done(intent === "require_change" ? t.users.requireChangeSet : t.users.updated);
}
