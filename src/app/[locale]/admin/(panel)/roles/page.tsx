import { notFound } from "next/navigation";
import { Check, Minus } from "lucide-react";
import { isLocale, pick } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";
import { requireAdminPage } from "@/lib/auth/admin";
import { Forbidden, PageHeader } from "@/components/admin/AdminShell";
import { CreateRoleForm, RoleEditor, type PermissionRow } from "@/components/admin/AccessManagers";
import type { AdminRoleRow } from "@/lib/data/types";

export default async function RolesAdmin({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDictionary(locale).admin;
  const { supabase, allowed } = await requireAdminPage(locale, "users.manage");
  if (!allowed) return <Forbidden message={t.errors.forbidden} />;
  const [rolesRes, permsRes, grantsRes, usersRes] = await Promise.all([
    supabase.from("admin_roles").select("*").order("sort_order").order("name_en"),
    supabase.from("admin_permissions").select("*").order("sort_order"),
    supabase.from("role_permissions").select("role_key, permission_key"),
    supabase.from("admin_users").select("role"),
  ]);
  const roles = (rolesRes.data ?? []) as AdminRoleRow[];
  const permissions = (permsRes.data ?? []) as PermissionRow[];
  const grants = (grantsRes.data ?? []) as { role_key: string; permission_key: string }[];
  const people = (key: string) => (usersRes.data ?? []).filter((u) => u.role === key).length;
  const granted = (key: string) => grants.filter((g) => g.role_key === key).map((g) => g.permission_key);
  const has = (role: string, perm: string) => role === "super_admin" || grants.some((g) => g.role_key === role && g.permission_key === perm);

  return (
    <>
      <PageHeader title={t.rolesPage.title} intro={t.rolesPage.intro} />

      <section className="card mb-8 overflow-x-auto" aria-labelledby="matrix">
        <h2 id="matrix" className="px-6 pt-6 text-lg font-semibold text-brand-900">
          {t.rolesPage.overview}
        </h2>
        <table className="mt-4 w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b border-line text-muted">
              <th scope="col" className="px-6 py-3 text-start font-medium">
                {t.rolesPage.permission}
              </th>
              {roles.map((r) => (
                <th key={r.key} scope="col" className="px-3 py-3 text-center font-medium">
                  <a href={`#role-${r.key}`} className="hover:underline">
                    {pick(r, "name", locale)}
                  </a>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {permissions.map((p) => (
              <tr key={p.key} className="border-b border-line last:border-0">
                <th scope="row" className="px-6 py-2.5 text-start font-normal">
                  {pick(p, "label", locale)}
                </th>
                {roles.map((r) => (
                  <td key={r.key} className="px-3 py-2.5 text-center">
                    {has(r.key, p.key) ? (
                      <Check className="mx-auto size-4 text-verdigris-700" aria-label={`${pick(r, "name", locale)}: ${pick(p, "label", locale)}`} />
                    ) : (
                      <Minus className="mx-auto size-4 text-line-strong" aria-hidden="true" />
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <div className="space-y-6">
        {roles.map((role) => (
          <RoleEditor key={role.key} locale={locale} role={role} permissions={permissions} granted={granted(role.key)} people={people(role.key)} t={t} />
        ))}
        <CreateRoleForm locale={locale} roles={roles} t={t} />
      </div>
    </>
  );
}
