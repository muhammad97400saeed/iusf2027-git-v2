import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { FacultyIcon } from "@/components/ui/FacultyIcon";
import { format, isLocale, pick } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";
import { getFaculties, getThemes, themesFor } from "@/lib/data/public";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: getDictionary(locale).faculty.indexTitle };
}

export default async function FacultiesIndex({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDictionary(locale);
  const [faculties, themes] = await Promise.all([getFaculties(), getThemes()]);

  return (
    <div className="container-page py-14 md:py-20">
      <h1 className="text-3xl font-semibold text-brand-900 md:text-4xl">{t.faculty.indexTitle}</h1>
      <p className="mt-4 max-w-[60ch] text-md text-muted">{t.faculty.indexIntro}</p>
      <ul className="mt-12 divide-y divide-line border-y border-line">
        {faculties.map((f) => {
          const count = themesFor(themes, f.id).length;
          return (
            <li key={f.id}>
              <Link href={`/${locale}/faculties/${f.slug}`} className="group grid gap-4 py-6 sm:grid-cols-[auto_1fr_auto] sm:items-center">
                <span className="flex size-12 items-center justify-center rounded-md bg-brand-900 text-white">
                  <FacultyIcon name={f.icon} className="size-6" strokeWidth={1.6} />
                </span>
                <span>
                  <span className="block text-lg font-semibold text-brand-900 group-hover:text-brand-700 group-hover:underline underline-offset-4">
                    {pick(f, "name", locale)}
                  </span>
                  <span className="mt-1 block max-w-[70ch] text-sm text-muted">{pick(f, "intro", locale)}</span>
                </span>
                <span className={`text-sm font-medium ${count ? "text-verdigris-700" : "text-accent-700"}`}>
                  {count === 0 ? t.home.themesComingSoon : count === 1 ? t.home.themeCountOne : format(t.home.themeCount, { n: count })}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
