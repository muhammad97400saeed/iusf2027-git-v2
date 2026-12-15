import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { FacultyIcon } from "@/components/ui/FacultyIcon";
import { RichText } from "@/components/ui/RichText";
import { format, isLocale, pick } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";
import { getContent, getFaculties, getFacultyBySlug, getSettings, getThemes, themesFor } from "@/lib/data/public";
import { contentText } from "@/lib/content";

type Params = Promise<{ locale: string; slug: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { locale, slug } = await params;
  if (!isLocale(locale)) return {};
  const faculty = await getFacultyBySlug(slug);
  if (!faculty) return {};
  return { title: pick(faculty, "name", locale), description: pick(faculty, "intro", locale) };
}

export default async function FacultyPage({ params }: { params: Params }) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDictionary(locale);
  const [faculty, faculties, themes, content, settings] = await Promise.all([
    getFacultyBySlug(slug),
    getFaculties(),
    getThemes(),
    getContent(),
    getSettings(),
  ]);
  if (!faculty) notFound();

  const facultyThemes = themesFor(themes, faculty.id);
  const conferenceThemes = themesFor(themes, null);
  const description = pick(faculty, "description", locale);
  const participation = pick(faculty, "participation", locale);
  const dean = locale === "ar" ? faculty.dean_name_ar : faculty.dean_name_en;
  const index = faculties.findIndex((f) => f.id === faculty.id);
  const prev = faculties[(index - 1 + faculties.length) % faculties.length];
  const next = faculties[(index + 1) % faculties.length];
  const home = `/${locale}`;
  const Prev = locale === "ar" ? ChevronRight : ChevronLeft;
  const Next = locale === "ar" ? ChevronLeft : ChevronRight;

  return (
    <>
      {/* Banner */}
      <section
        className="relative isolate overflow-hidden bg-brand-900 text-white"
        aria-labelledby="faculty-title"
      >
        {faculty.banner_url && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={faculty.banner_url} alt="" className="absolute inset-0 -z-10 size-full object-cover opacity-30" />
        )}
        <div className="container-page py-12 md:py-16">
          <nav aria-label="Breadcrumb" className="text-sm text-brand-200">
            <ol className="flex flex-wrap items-center gap-2">
              <li>
                <Link href={home} className="hover:text-white hover:underline">{t.nav.home}</Link>
              </li>
              <li aria-hidden="true">/</li>
              <li>
                <Link href={`${home}/faculties`} className="hover:text-white hover:underline">{t.faculty.allFaculties}</Link>
              </li>
            </ol>
          </nav>
          <div className="mt-8 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
            <div className="flex items-start gap-5">
              <span className="flex size-16 shrink-0 items-center justify-center rounded-lg bg-white text-brand-900">
                <FacultyIcon name={faculty.icon} className="size-8" strokeWidth={1.5} />
              </span>
              <div>
                <h1 id="faculty-title" className="text-[clamp(1.9rem,4.5vw,3rem)] font-semibold leading-tight tracking-tight">
                  {pick(faculty, "name", locale)}
                </h1>
                <p className="mt-2 text-md text-brand-200">
                  {facultyThemes.length === 0
                    ? t.home.themesComingSoon
                    : facultyThemes.length === 1
                      ? t.home.themeCountOne
                      : format(t.home.themeCount, { n: facultyThemes.length })}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href={`${home}/submit/abstract?faculty=${faculty.slug}`} className="btn bg-white text-brand-900 hover:bg-brand-50">
                {t.home.ctaAbstract}
              </Link>
              <Link
                href={`${home}/submit/project?faculty=${faculty.slug}`}
                className="btn border-[1.5px] border-white/70 text-white hover:bg-white/10"
              >
                {t.home.ctaProject}
              </Link>
            </div>
          </div>
        </div>
      </section>

      <div className="container-page grid gap-12 py-14 md:py-20 lg:grid-cols-12">
        {/* Introduction */}
        <div className="lg:col-span-4">
          {description && <RichText text={description} className="prose-body text-base text-muted" />}
          {dean && (
            <div className="mt-8 border-s-2 border-accent-500 ps-4">
              <p className="text-sm text-muted">{t.faculty.deanLabel}</p>
              <p className="font-semibold text-brand-900">{dean}</p>
            </div>
          )}
        </div>

        {/* Themes */}
        <div className="lg:col-span-8">
          <h2 className="text-2xl font-semibold text-brand-900">
            {facultyThemes.length ? t.faculty.themesHeading : t.faculty.noThemesHeading}
          </h2>

          {facultyThemes.length > 0 ? (
            <ol className="mt-8 space-y-4">
              {facultyThemes.map((theme, i) => {
                const areas = locale === "ar" ? theme.areas_ar : theme.areas_en;
                const desc = pick(theme, "description", locale);
                return (
                  <li key={theme.id} className="card p-6 md:p-7">
                    <p className="text-sm font-medium text-accent-700">{format(t.faculty.themeLabel, { n: i + 1 })}</p>
                    <h3 className="mt-2 text-lg font-semibold leading-snug text-brand-900">{pick(theme, "title", locale)}</h3>
                    {desc && <p className="mt-3 max-w-[70ch] text-base text-muted">{desc}</p>}
                    {areas.length > 0 && (
                      <div className="mt-4">
                        <p className="sr-only">{t.faculty.areasLabel}</p>
                        <ul className="flex flex-wrap gap-2">
                          {areas.map((a) => (
                            <li key={a} className="rounded-md bg-brand-50 px-2.5 py-1 text-sm text-brand-800">
                              {a}
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
          ) : (
            <div className="mt-6">
              <RichText text={contentText(content, "faculty.no_themes", locale, settings)} className="prose-body text-muted" />
              <h3 className="mt-10 text-md font-semibold text-brand-900">{t.faculty.conferenceThemesFallback}</h3>
              <ol className="mt-4 space-y-3">
                {conferenceThemes.map((theme, i) => (
                  <li key={theme.id} className="card flex gap-4 p-5">
                    <span className="text-xl font-light text-accent-500 ltr-isolate" aria-hidden="true">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span className="font-medium text-brand-900">{pick(theme, "title", locale)}</span>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {participation && (
            <section className="mt-14 rounded-lg bg-brand-50 p-6 md:p-8" aria-labelledby="participation-title">
              <h2 id="participation-title" className="text-xl font-semibold text-brand-900">
                {t.faculty.participationHeading}
              </h2>
              <RichText text={participation} className="prose-body mt-4 text-base" />
            </section>
          )}

          <section className="mt-14 border-t border-line pt-10" aria-labelledby="take-part-title">
            <h2 id="take-part-title" className="text-xl font-semibold text-brand-900">{t.faculty.submitHeading}</h2>
            <p className="mt-2 max-w-[60ch] text-muted">{t.faculty.submitText}</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href={`${home}/submit/abstract?faculty=${faculty.slug}`} className="btn btn-primary">
                {t.home.ctaAbstract}
              </Link>
              <Link href={`${home}/submit/project?faculty=${faculty.slug}`} className="btn btn-secondary">
                {t.home.ctaProject}
              </Link>
            </div>
          </section>
        </div>
      </div>

      {faculties.length > 1 && (
        <nav aria-label={t.faculty.otherFaculties} className="container-page">
          <div className="grid gap-4 border-t border-line pt-8 sm:grid-cols-2">
            <Link href={`${home}/faculties/${prev.slug}`} className="group flex items-center gap-3 rounded-lg p-3 hover:bg-brand-50">
              <Prev className="size-5 text-brand-700" aria-hidden="true" />
              <span>
                <span className="block text-xs text-muted">{t.common.previous}</span>
                <span className="font-medium text-brand-900">{pick(prev, "name", locale)}</span>
              </span>
            </Link>
            <Link href={`${home}/faculties/${next.slug}`} className="group flex items-center justify-end gap-3 rounded-lg p-3 text-end hover:bg-brand-50">
              <span>
                <span className="block text-xs text-muted">{t.common.next}</span>
                <span className="font-medium text-brand-900">{pick(next, "name", locale)}</span>
              </span>
              <Next className="size-5 text-brand-700" aria-hidden="true" />
            </Link>
          </div>
        </nav>
      )}
    </>
  );
}
