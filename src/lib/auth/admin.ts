import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createSessionClient } from "@/lib/supabase/server";
import { isPermission, type AdminRole, type Permission } from "@/lib/data/types";
import type { Locale } from "@/lib/i18n/config";

export interface AdminUser {
  user_id: string;
  email: string;
  full_name: string | null;
  role: AdminRole;
  role_name_en: string;
  role_name_ar: string;
  must_change_password: boolean;
  last_sign_in_at: string | null;
  permissions: Permission[];
}

/**
 * Current Supabase user + their admin profile and effective permissions
 * (null if the account is not an active admin). Permissions come from the
 * database (admin_my_permissions), the same source RLS uses.
 */
export const getAdminContext = cache(async () => {
  const supabase = await createSessionClient();
  const { data } = await supabase.auth.getUser();
  const user = data.user;
  if (!user) return { supabase, user: null, admin: null as AdminUser | null };
  const { data: me, error } = await supabase.rpc("admin_my_permissions");
  if (error || !me) return { supabase, user, admin: null as AdminUser | null };
  const admin = me as AdminUser;
  admin.permissions = (admin.permissions ?? []).filter((p: string) => isPermission(p));
  return { supabase, user, admin };
});

export type Need = Permission | Permission[];

/** True when the admin holds the permission (array: any of them). */
export function can(admin: AdminUser | null | undefined, need?: Need): boolean {
  if (!admin) return false;
  if (!need) return true;
  const list = Array.isArray(need) ? need : [need];
  return list.length === 0 || list.some((p) => admin.permissions.includes(p));
}

/** Builds a quick `has(permission)` helper for components. */
export function permissionSet(admin: AdminUser | null | undefined) {
  const set = new Set<Permission>(admin?.permissions ?? []);
  return (p: Permission) => set.has(p);
}

/**
 * For admin pages: redirects to sign-in when there is no session and
 * reports whether the admin holds `need` (any of the listed permissions).
 */
export async function requireAdminPage(locale: Locale, need?: Need) {
  const ctx = await getAdminContext();
  if (!ctx.user) redirect(`/${locale}/admin/login`);
  const allowed = Boolean(ctx.admin && !ctx.admin.must_change_password && can(ctx.admin, need));
  return { ...ctx, allowed, has: permissionSet(ctx.admin) };
}

export type ActionGuard =
  | { ok: true; supabase: Awaited<ReturnType<typeof createSessionClient>>; admin: AdminUser }
  | { ok: false };

/**
 * For server actions: verifies the caller is an active admin holding `need`
 * (any of the listed permissions). The database checks again (RLS and the
 * permission checks inside every admin_* function).
 */
export async function guardAction(need?: Need): Promise<ActionGuard> {
  const ctx = await getAdminContext();
  if (!ctx.user || !ctx.admin) return { ok: false };
  if (ctx.admin.must_change_password) return { ok: false };
  if (!can(ctx.admin, need)) return { ok: false };
  return { ok: true, supabase: ctx.supabase, admin: ctx.admin };
}
