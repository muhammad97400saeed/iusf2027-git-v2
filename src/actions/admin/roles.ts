"use server";

import { revalidatePath } from "next/cache";
import { guardAction } from "@/lib/auth/admin";
import { dbError } from "@/lib/db/errors";
import { getDictionary } from "@/lib/i18n";
import { isPermission, RESERVED_PERMISSIONS, type Permission } from "@/lib/data/types";
import { done, failed, localeOf, str, type ActionState } from "@/lib/action-state";

const KEY = /^[a-z][a-z0-9_]{1,40}$/;

/** Replaces a role's permissions (and, for custom roles, its names) with the submitted set. */
export async function saveRole(_prev: ActionState, form: FormData): Promise<ActionState> {
  const locale = localeOf(form);
  const t = getDictionary(locale).admin;
  const guard = await guardAction("users.manage");
  if (!guard.ok) return failed(t.errors.forbidden);
  const key = str(form, "key", 60);
  if (!KEY.test(key) || key === "super_admin") return failed(t.errors.forbidden);

  const wanted = new Set(
    form
      .getAll("permissions")
      .map(String)
      .filter((p): p is Permission => isPermission(p) && !RESERVED_PERMISSIONS.includes(p as Permission)),
  );
  try {
    const role = await guard.db.adminRole.findUnique({ where: { key }, select: { is_system: true } });
    if (!role) return failed(t.errors.generic);

    if (!role.is_system) {
      const nameEn = str(form, "name_en", 80);
      const nameAr = str(form, "name_ar", 80);
      if (nameEn.length < 2 || nameAr.length < 2) return failed(t.errors.validation);
      await guard.db.adminRole.updateMany({
        where: { key },
        data: { name_en: nameEn, name_ar: nameAr, description_en: str(form, "description_en", 300), description_ar: str(form, "description_ar", 300) },
      });
    }

    const current = await guard.db.rolePermission.findMany({ where: { role_key: key }, select: { permission_key: true } });
    const have = new Set(current.map((r) => r.permission_key));
    const remove = [...have].filter((p) => !wanted.has(p as Permission));
    const add = [...wanted].filter((p) => !have.has(p));
    if (remove.length) {
      await guard.db.rolePermission.deleteMany({ where: { role_key: key, permission_key: { in: remove } } });
    }
    if (add.length) {
      await guard.db.rolePermission.createMany({ data: add.map((p) => ({ role_key: key, permission_key: p })) });
    }
  } catch (e) {
    dbError("roles", e);
    return failed(t.errors.generic);
  }
  revalidatePath(`/${locale}/admin`, "layout");
  return done(t.rolesPage.saved);
}

export async function createRole(_prev: ActionState, form: FormData): Promise<ActionState> {
  const locale = localeOf(form);
  const t = getDictionary(locale).admin;
  const guard = await guardAction("users.manage");
  if (!guard.ok) return failed(t.errors.forbidden);
  const key = str(form, "key", 60).toLowerCase();
  const nameEn = str(form, "name_en", 80);
  const nameAr = str(form, "name_ar", 80);
  const errors: Record<string, string> = {};
  if (!KEY.test(key)) errors.key = t.rolesPage.keyHint;
  if (nameEn.length < 2) errors.name_en = t.errors.validation;
  if (nameAr.length < 2) errors.name_ar = t.errors.validation;
  if (Object.keys(errors).length) return failed(t.errors.validation, errors);

  try {
    await guard.db.adminRole.create({
      data: {
        key,
        name_en: nameEn,
        name_ar: nameAr,
        description_en: str(form, "description_en", 300),
        description_ar: str(form, "description_ar", 300),
        sort_order: 50,
      },
    });
  } catch (e) {
    if (dbError("roles", e).code === "23505") return failed(t.rolesPage.keyTaken, { key: t.rolesPage.keyTaken });
    return failed(t.errors.generic);
  }

  const from = str(form, "copy_from", 60);
  if (from && from !== "super_admin" && KEY.test(from)) {
    try {
      const granted = await guard.db.rolePermission.findMany({ where: { role_key: from }, select: { permission_key: true } });
      await guard.db.rolePermission.createMany({ data: granted.map((r) => ({ role_key: key, permission_key: r.permission_key })) });
    } catch (e) {
      dbError("roles", e); // the role exists; its permissions can still be ticked by hand
    }
  }
  revalidatePath(`/${locale}/admin/roles`);
  return done(t.rolesPage.created, { created: true });
}

export async function deleteRole(_prev: ActionState, form: FormData): Promise<ActionState> {
  const locale = localeOf(form);
  const t = getDictionary(locale).admin;
  const guard = await guardAction("users.manage");
  if (!guard.ok) return failed(t.errors.forbidden);
  const key = str(form, "key", 60);
  try {
    if ((await guard.db.adminUser.count({ where: { role: key } })) > 0) return failed(t.rolesPage.deleteBlocked);
    await guard.db.adminRole.deleteMany({ where: { key, is_system: false } });
  } catch (e) {
    dbError("roles", e);
    return failed(t.errors.generic);
  }
  revalidatePath(`/${locale}/admin/roles`);
  return done(t.rolesPage.deleted);
}
