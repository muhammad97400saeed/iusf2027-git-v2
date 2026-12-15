import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, ExternalLink } from "lucide-react";
import { isLocale, pick } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";
import { requireAdminPage } from "@/lib/auth/admin";
import { Forbidden, PageHeader } from "@/components/admin/AdminShell";
import { FacultyForm, ImageField, ThemeEditor } from "@/components/admin/Editors";
import type { Faculty, Theme } from "@/lib/data/types";

export default async function FacultyAdmin({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  if (!isLocale(locale) || !/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const t = getDictionary(locale).admin;
  const { supabase, allowed, has } = await requireAdminPage(locale, "faculties.manage");
  if (!allowed) return <Forbidden message={t.errors.forbidden} />;
  const [{ data: faculty }, { data: themes }] = await Promise.all([
    supabase.from("faculties").select("*").eq("id", id).maybeSingle(),
    supabase.from("themes").select("*").eq("faculty_id", id).order("sort_order"),
  ]);
  if (!faculty) notFound();
  const f = faculty as Faculty;
  const Back = locale === "ar" ? ArrowRight : ArrowLeft;
  return (
    <>
      <Link href={`/${locale}/admin/faculties`} className="mb-4 inline-flex items-center gap-2 text-sm text-brand-700 hover:underline">
        <Back className="size-4" aria-hidden="true" />
        {t.faculties.backToList}
      </Link>
      <PageHeader
        title={pick(f, "name", locale)}
        actions={
          <a href={`/${locale}/faculties/${f.slug}`} target="_blank" rel="noopener noreferrer" className="btn btn-secondary btn-sm">
            {t.nav.viewSite}
            <ExternalLink className="size-4" aria-hidden="true" />
          </a>
        }
      />
      <div className="grid gap-6 xl:grid-cols-3">
        <section className="xl:col-span-2" aria-labelledby="faculty-details">
          <h2 id="faculty-details" className="mb-3 text-lg font-semibold text-brand-900">{t.faculties.details}</h2>
          <FacultyForm locale={locale} faculty={f} t={t} canDelete={has("faculties.manage")} />
        </section>
        <section aria-labelledby="faculty-media" className="space-y-6">
          <h2 id="faculty-media" className="text-lg font-semibold text-brand-900">{t.faculties.media}</h2>
          <div className="card space-y-8 p-5">
            <ImageField locale={locale} facultyId={f.id} column="banner_url" label={t.faculties.fields.banner} url={f.banner_url} t={t} />
            <ImageField locale={locale} facultyId={f.id} column="card_image_url" label={t.faculties.fields.cardImage} url={f.card_image_url} t={t} />
          </div>
        </section>
      </div>
      <section className="mt-10" aria-labelledby="themes-title">
        <h2 id="themes-title" className="mb-3 text-lg font-semibold text-brand-900">{t.faculties.themes.heading}</h2>
        <ThemeEditor locale={locale} facultyId={f.id} themes={(themes ?? []) as Theme[]} t={t} />
      </section>
    </>
  );
}
