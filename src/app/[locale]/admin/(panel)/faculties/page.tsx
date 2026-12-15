import Link from "next/link";
import { notFound } from "next/navigation";
import { Plus, TriangleAlert } from "lucide-react";
import { format, isLocale, pick } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";
import { requireAdminPage } from "@/lib/auth/admin";
import { Forbidden, PageHeader } from "@/components/admin/AdminShell";
import { FacultyIcon } from "@/components/ui/FacultyIcon";
import type { Faculty, Theme } from "@/lib/data/types";

export default async function FacultiesAdmin({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDictionary(locale).admin;
  const { supabase, allowed } = await requireAdminPage(locale, "faculties.manage");
  if (!allowed) return <Forbidden message={t.errors.forbidden} />;
  const [{ data: faculties }, { data: themes }] = await Promise.all([
    supabase.from("faculties").select("*").order("sort_order"),
    supabase.from("themes").select("id, faculty_id, needs_review, is_published"),
  ]);
  const list = (faculties ?? []) as Faculty[];
  const allThemes = (themes ?? []) as Pick<Theme, "id" | "faculty_id" | "needs_review" | "is_published">[];
  return (
    <>
      <PageHeader
        title={t.faculties.title}
        intro={t.faculties.intro}
        actions={
          <Link href={`/${locale}/admin/faculties/new`} className="btn btn-primary btn-sm">
            <Plus className="size-4" aria-hidden="true" />
            {t.faculties.add}
          </Link>
        }
      />
      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {list.map((f) => {
          const own = allThemes.filter((th) => th.faculty_id === f.id);
          const review = own.filter((th) => th.needs_review).length;
          return (
            <li key={f.id}>
              <Link href={`/${locale}/admin/faculties/${f.id}`} className="card flex h-full gap-4 p-5 hover:border-brand-700">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-md bg-brand-900 text-white">
                  <FacultyIcon name={f.icon} className="size-5" />
                </span>
                <span className="min-w-0">
                  <span className="block font-medium text-brand-900">{pick(f, "name", locale)}</span>
                  <span className="mt-2 flex flex-wrap gap-2">
                    <span className={`badge ${f.is_published ? "bg-verdigris-100 text-verdigris-700" : "bg-brand-100 text-muted"}`}>
                      {f.is_published ? t.faculties.published : t.faculties.unpublished}
                    </span>
                    <span className="badge bg-brand-100 text-brand-800">{format(t.faculties.themesCount, { n: own.length })}</span>
                    {review > 0 && (
                      <span className="badge bg-accent-100 text-accent-700">
                        <TriangleAlert className="size-3" aria-hidden="true" />
                        {format(t.faculties.needsReviewCount, { n: review })}
                      </span>
                    )}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}
