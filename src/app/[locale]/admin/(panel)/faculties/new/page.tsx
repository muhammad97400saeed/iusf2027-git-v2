import { notFound } from "next/navigation";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";
import { requireAdminPage } from "@/lib/auth/admin";
import { Forbidden, PageHeader } from "@/components/admin/AdminShell";
import { FacultyForm } from "@/components/admin/Editors";

export default async function NewFaculty({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDictionary(locale).admin;
  const { allowed } = await requireAdminPage(locale, "faculties.manage");
  if (!allowed) return <Forbidden message={t.errors.forbidden} />;
  return (
    <>
      <PageHeader title={t.faculties.add} />
      <FacultyForm locale={locale} faculty={null} t={t} canDelete={false} />
    </>
  );
}
