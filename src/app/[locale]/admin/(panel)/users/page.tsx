import { notFound } from "next/navigation";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";
import { requireAdminPage } from "@/lib/auth/admin";
import { Forbidden, PageHeader } from "@/components/admin/AdminShell";
import { UsersManager, type AdminListRow } from "@/components/admin/AccessManagers";
import { formatDateTime } from "@/lib/format";

export default async function UsersAdmin({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  const t = dict.admin;
  const { db, allowed, user } = await requireAdminPage(locale, "users.manage");
  if (!allowed) return <Forbidden message={t.errors.forbidden} />;
  const [rows, roles, faculties] = await Promise.all([
    db.adminUser.findMany({
      omit: { created_at: true, created_by: true },
      include: { allowed_faculties: { select: { faculty_id: true } } },
      orderBy: { created_at: "asc" },
    }),
    db.adminRole.findMany({ orderBy: [{ sort_order: "asc" }, { name_en: "asc" }] }),
    db.faculty.findMany({
      select: { id: true, name_en: true, name_ar: true, short_name_en: true, short_name_ar: true },
      orderBy: [{ sort_order: "asc" }, { name_en: "asc" }],
    }),
  ]);
  const users: AdminListRow[] = rows.map(({ last_sign_in_at, allowed_faculties, ...u }) => ({
    ...u,
    allowed_faculty_ids: allowed_faculties.map((f) => f.faculty_id),
    last_sign_in_label: formatDateTime(last_sign_in_at?.toISOString() ?? null, locale) || dict.common.never,
  }));
  return (
    <>
      <PageHeader title={t.users.title} intro={t.users.intro} />
      <UsersManager locale={locale} users={users} roles={roles} faculties={faculties} currentUserId={user?.id ?? ""} t={t} />
    </>
  );
}
