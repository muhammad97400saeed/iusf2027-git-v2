import { notFound } from "next/navigation";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";
import { requireAdminPage } from "@/lib/auth/admin";
import { Forbidden, PageHeader } from "@/components/admin/AdminShell";
import { ThemeEditor } from "@/components/admin/Editors";

export default async function ConferenceThemes({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDictionary(locale).admin;
  const { db, allowed } = await requireAdminPage(locale, "faculties.manage");
  if (!allowed) return <Forbidden message={t.errors.forbidden} />;
  const themes = await db.theme.findMany({ where: { faculty_id: null }, orderBy: { sort_order: "asc" } });
  return (
    <>
      <PageHeader title={t.conferenceThemes.title} intro={t.conferenceThemes.intro} />
      <ThemeEditor locale={locale} facultyId={null} themes={themes} t={t} />
    </>
  );
}
