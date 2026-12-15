"use server";

import { revalidatePath } from "next/cache";
import { guardAction } from "@/lib/auth/admin";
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
  const { data: role } = await guard.supabase.from("admin_roles").select("key, is_system").eq("key", key).maybeSingle();
  if (!role) return failed(t.errors.generic);

  if (!role.is_system) {
    const nameEn = str(form, "name_en", 80);
    const nameAr = str(form, "name_ar", 80);
    if (nameEn.length < 2 || nameAr.length < 2) return failed(t.errors.validation);
    const { error } = await guard.supabase
      .from("admin_roles")
      .update({ name_en: nameEn, name_ar: nameAr, description_en: str(form, "description_en", 300), description_ar: str(form, "description_ar", 300) })
      .eq("key", key);
    if (error) return failed(t.errors.generic);
  }

  const { data: current } = await guard.supabase.from("role_permissions").select("permission_key").eq("role_key", key);
  const have = new Set((current ?? []).map((r) => r.permission_key as string));
  const remove = [...have].filter((p) => !wanted.has(p as Permission));
  const add = [...wanted].filter((p) => !have.has(p));
  if (remove.length) {
    const { error } = await guard.supabase.from("role_permissions").delete().eq("role_key", key).in("permission_key", remove);
    if (error) return failed(t.errors.generic);
  }
  if (add.length) {
    const { error } = await guard.supabase.from("role_permissions").insert(add.map((p) => ({ role_key: key, permission_key: p })));
    if (error) return failed(t.errors.generic);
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

  const { error } = await guard.supabase.from("admin_roles").insert({
    key,
    name_en: nameEn,
    name_ar: nameAr,
    description_en: str(form, "description_en", 300),
    description_ar: str(form, "description_ar", 300),
    sort_order: 50,
  });
  if (error) return failed(error.code === "23505" ? t.rolesPage.keyTaken : t.errors.generic, error.code === "23505" ? { key: t.rolesPage.keyTaken } : undefined);

  const from = str(form, "copy_from", 60);
  if (from && from !== "super_admin" && KEY.test(from)) {
    const { data } = await guard.supabase.from("role_permissions").select("permission_key").eq("role_key", from);
    if (data?.length) {
      await guard.supabase.from("role_permissions").insert(data.map((r) => ({ role_key: key, permission_key: r.permission_key })));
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
  const { count } = await guard.supabase.from("admin_users").select("user_id", { count: "exact", head: true }).eq("role", key);
  if ((count ?? 0) > 0) return failed(t.rolesPage.deleteBlocked);
  const { error } = await guard.supabase.from("admin_roles").delete().eq("key", key).eq("is_system", false);
  if (error) return failed(t.errors.generic);
  revalidatePath(`/${locale}/admin/roles`);
  return done(t.rolesPage.deleted);
}
