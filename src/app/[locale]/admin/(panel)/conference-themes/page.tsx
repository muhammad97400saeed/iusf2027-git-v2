import { notFound } from "next/navigation";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";
import { requireAdminPage } from "@/lib/auth/admin";
import { Forbidden, PageHeader } from "@/components/admin/AdminShell";
import { ThemeEditor } from "@/components/admin/Editors";
import type { Theme } from "@/lib/data/types";

export default async function ConferenceThemes({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDictionary(locale).admin;
  const { supabase, allowed } = await requireAdminPage(locale, "faculties.manage");
  if (!allowed) return <Forbidden message={t.errors.forbidden} />;
  const { data } = await supabase.from("themes").select("*").is("faculty_id", null).order("sort_order");
  return (
    <>
      <PageHeader title={t.conferenceThemes.title} intro={t.conferenceThemes.intro} />
      <ThemeEditor locale={locale} facultyId={null} themes={(data ?? []) as Theme[]} t={t} />
    </>
  );
}
