import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowDown, ArrowUp, Plus, TriangleAlert } from "lucide-react";
import { format, isLocale, pick } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";
import { requireAdminPage } from "@/lib/auth/admin";
import { Forbidden, PageHeader } from "@/components/admin/AdminShell";
import { ActionForm, SubmitButton } from "@/components/admin/ActionForm";
import { FacultyIcon } from "@/components/ui/FacultyIcon";
import { moveFaculty } from "@/actions/admin/content";

export default async function FacultiesAdmin({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDictionary(locale).admin;
  const { db, allowed } = await requireAdminPage(locale, "faculties.manage");
  if (!allowed) return <Forbidden message={t.errors.forbidden} />;
  const faculties = await db.faculty.findMany({
    include: { themes: { select: { needs_review: true } } },
    // The order of the website (getFaculties), which the arrows change.
    orderBy: [{ sort_order: "asc" }, { name_en: "asc" }],
  });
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
      <p className="mb-4 text-sm text-muted">{t.faculties.orderHint}</p>
      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {faculties.map((f, i) => {
          const review = f.themes.filter((th) => th.needs_review).length;
          const name = pick(f, "name", locale);
          return (
            <li key={f.id}>
              <ActionForm
                action={moveFaculty}
                locale={locale}
                hidden={{ id: f.id }}
                progressive
                className="card h-full p-5 hover:border-brand-700"
              >
                <div className="flex gap-3">
                  <Link href={`/${locale}/admin/faculties/${f.id}`} className="flex min-w-0 flex-1 gap-4 rounded-sm">
                    <span className="flex size-11 shrink-0 items-center justify-center rounded-md bg-brand-900 text-white">
                      <FacultyIcon name={f.icon} className="size-5" />
                    </span>
                    <span className="min-w-0">
                      <span className="block font-medium text-brand-900">{name}</span>
                      <span className="mt-2 flex flex-wrap gap-2">
                        <span className="badge bg-brand-900 text-white">{format(t.faculties.position, { n: i + 1 })}</span>
                        <span className={`badge ${f.is_published ? "bg-verdigris-100 text-verdigris-700" : "bg-brand-100 text-muted"}`}>
                          {f.is_published ? t.faculties.published : t.faculties.unpublished}
                        </span>
                        <span className="badge bg-brand-100 text-brand-800">{format(t.faculties.themesCount, { n: f.themes.length })}</span>
                        {review > 0 && (
                          <span className="badge bg-accent-100 text-accent-700">
                            <TriangleAlert className="size-3" aria-hidden="true" />
                            {format(t.faculties.needsReviewCount, { n: review })}
                          </span>
                        )}
                      </span>
                    </span>
                  </Link>
                  <span className="flex shrink-0 flex-col gap-1">
                    <SubmitButton
                      name="direction"
                      value="up"
                      label={format(t.faculties.moveUp, { name })}
                      disabled={i === 0}
                      className="btn btn-quiet btn-sm px-2"
                    >
                      <ArrowUp className="size-4" aria-hidden="true" />
                    </SubmitButton>
                    <SubmitButton
                      name="direction"
                      value="down"
                      label={format(t.faculties.moveDown, { name })}
                      disabled={i === faculties.length - 1}
                      className="btn btn-quiet btn-sm px-2"
                    >
                      <ArrowDown className="size-4" aria-hidden="true" />
                    </SubmitButton>
                  </span>
                </div>
              </ActionForm>
            </li>
          );
        })}
      </ul>
    </>
  );
}
