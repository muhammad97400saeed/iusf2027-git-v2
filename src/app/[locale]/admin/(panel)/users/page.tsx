import { notFound } from "next/navigation";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";
import { requireAdminPage } from "@/lib/auth/admin";
import { Forbidden, PageHeader } from "@/components/admin/AdminShell";
import { UsersManager, type AdminListRow } from "@/components/admin/AccessManagers";
import { formatDateTime } from "@/lib/format";
import type { AdminRoleRow } from "@/lib/data/types";

export default async function UsersAdmin({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  const t = dict.admin;
  const { supabase, allowed, user } = await requireAdminPage(locale, "users.manage");
  if (!allowed) return <Forbidden message={t.errors.forbidden} />;
  const [usersRes, rolesRes] = await Promise.all([
    supabase
      .from("admin_users")
      .select("user_id, email, full_name, role, is_active, must_change_password, last_sign_in_at")
      .order("created_at"),
    supabase.from("admin_roles").select("*").order("sort_order").order("name_en"),
  ]);
  const users: AdminListRow[] = ((usersRes.data ?? []) as Omit<AdminListRow, "last_sign_in_label">[]).map((u) => ({
    ...u,
    last_sign_in_label: u.last_sign_in_at ? formatDateTime(u.last_sign_in_at, locale) : dict.common.never,
  }));
  return (
    <>
      <PageHeader title={t.users.title} intro={t.users.intro} />
      <UsersManager locale={locale} users={users} roles={(rolesRes.data ?? []) as AdminRoleRow[]} currentUserId={user?.id ?? ""} t={t} />
    </>
  );
}
