import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, FileText, Users } from "lucide-react";
import { FacultyConstellation } from "@/components/site/FacultyConstellation";
import { FacultyIcon } from "@/components/ui/FacultyIcon";
import { RichText } from "@/components/ui/RichText";
import { format, isLocale, pick } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";
import { getCommittee, getContent, getFaculties, getSettings, getThemes, themesFor } from "@/lib/data/public";
import { contentText } from "@/lib/content";
import { daysUntil, formatDateRange, formatDeadline } from "@/lib/format";

export default async function HomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDictionary(locale);
  const [settings, faculties, themes, content, committee] = await Promise.all([
    getSettings(),
    getFaculties(),
    getThemes(),
    getContent(),
    getCommittee(),
  ]);

  const text = (key: string) => contentText(content, key, locale, settings);
  const conferenceThemes = themesFor(themes, null);
  const days = daysUntil(settings.abstract_deadline);
  const deadline = formatDeadline(settings.abstract_deadline, locale);
  const dates = formatDateRange(settings.start_date, settings.end_date, locale);
  const open = settings.submissions_open && days !== null;
  const patrons = committee.filter((c) => c.group_key === "patron");
  const organisers = committee.filter((c) => c.group_key === "committee");
  const countdown =
    days === null ? t.home.deadlinePassed : days === 0 ? t.home.lastDay : days === 1 ? t.home.dayLeft : format(t.home.daysLeft, { n: days });
  const home = `/${locale}`;

  return (
    <>
      {/* ------------------------------------------------------------ Hero */}
      <section className="relative overflow-hidden" aria-labelledby="hero-title">
        <div className="container-page grid items-center gap-10 pb-14 pt-12 md:pt-16 lg:grid-cols-12 lg:gap-6 lg:pb-16">
          <div className="lg:col-span-7">
            <p className="inline-flex items-center gap-2 rounded-full border border-brand-200 bg-brand-50 px-3 py-1 text-sm font-medium text-brand-800">
              <span className={`size-2 rounded-full ${open ? "bg-verdigris-600" : "bg-muted"}`} aria-hidden="true" />
              {open ? t.home.firstCall : t.home.deadlinePassed}
            </p>
            <h1 id="hero-title" className="mt-6 text-[clamp(3.5rem,11vw,7.5rem)] font-semibold leading-[0.95] tracking-[-0.035em] text-brand-900">
              <span className="ltr-isolate">{settings.short_name}</span>
            </h1>
            <p className="mt-4 text-xl font-medium text-brand-800 md:text-2xl">{pick(settings, "conference_name", locale)}</p>
            <p className="mt-3 font-serif text-xl italic text-brand-700 md:text-[1.6rem] rtl:not-italic">
              {pick(settings, "tagline", locale)}
            </p>
            <p className="mt-6 max-w-[56ch] text-md text-muted">{text("home.hero_intro")}</p>
            <div className="mt-8 grid max-w-2xl gap-4 sm:grid-cols-2">
              <Link
                href={`${home}/submit/abstract`}
                className="group flex gap-4 rounded-lg bg-accent-600 p-5 text-white transition-colors hover:bg-accent-700"
              >
                <FileText className="mt-0.5 size-6 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <span>
                  <span className="block text-lg font-semibold leading-snug underline-offset-4 group-hover:underline">{t.home.ctaAbstract}</span>
                  <span className="mt-1 block text-sm">{t.home.ctaAbstractNote}</span>
                </span>
              </Link>
              <Link
                href={`${home}/submit/project`}
                className="group flex gap-4 rounded-lg bg-brand-900 p-5 text-white ring-2 ring-accent-500 ring-offset-2 transition-colors hover:bg-brand-800"
              >
                <Users className="mt-0.5 size-6 shrink-0 text-accent-300" strokeWidth={1.75} aria-hidden="true" />
                <span>
                  <span className="block text-lg font-semibold leading-snug underline-offset-4 group-hover:underline">{t.home.ctaProject}</span>
                  <span className="mt-1 block text-sm text-brand-100">{t.home.ctaProjectNote}</span>
                </span>
              </Link>
            </div>
          </div>
          <div className="hidden lg:col-span-5 lg:block">
            <FacultyConstellation
              locale={locale}
              label={t.home.constellationLabel}
              centerLabel={t.home.centerLabel}
              nodes={faculties.map((f) => ({
                slug: f.slug,
                label: pick(f, "short_name", locale) || pick(f, "name", locale),
                name: pick(f, "name", locale),
                icon: f.icon,
              }))}
            />
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------ Date band */}
      <section aria-label={t.home.datesLabel} className="bg-brand-900 text-white">
        <div className="container-page grid gap-6 py-7 md:grid-cols-[auto_1fr_auto] md:items-center md:gap-10">
          <div>
            <p className="text-sm text-brand-200">{t.home.datesLabel}</p>
            <p className="mt-1 text-[clamp(1.75rem,4vw,2.5rem)] font-semibold tracking-tight">{dates}</p>
          </div>
          <div className="hidden h-px bg-brand-700 md:block" aria-hidden="true" />
          <div className="md:text-end">
            <p className="text-sm text-brand-200">{t.home.deadlineLabel}</p>
            <p className="mt-1 text-xl font-medium">{deadline}</p>
            <p className="mt-1 text-sm font-medium text-accent-300">{countdown}</p>
          </div>
        </div>
      </section>

      {/* ---------------------------------------------------------- About */}
      <section id="about" aria-labelledby="about-title" className="scroll-mt-32 py-20 md:py-24">
        <div className="container-page grid gap-8 md:grid-cols-12">
          <h2 id="about-title" className="heading-display text-2xl font-semibold text-brand-900 md:col-span-4 md:text-3xl">
            {t.home.aboutHeading}
          </h2>
          <div className="md:col-span-8">
            <RichText text={text("home.about_body")} />
          </div>
        </div>

        {(patrons.length > 0 || organisers.length > 0) && (
          <div className="container-page mt-16 grid gap-10 border-t border-line pt-12 md:grid-cols-12">
            {patrons.length > 0 && (
              <div className="md:col-span-4">
                <h3 className="text-sm font-medium text-accent-700">{t.home.patronageHeading}</h3>
                <ul className="mt-4 space-y-4">
                  {patrons.map((p) => (
                    <li key={p.id}>
                      <p className="font-semibold text-brand-900">{pick(p, "name", locale)}</p>
                      <p className="text-sm text-muted">{pick(p, "role", locale)}</p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {organisers.length > 0 && (
              <div className="md:col-span-8">
                <h3 className="text-sm font-medium text-accent-700">{t.home.committeeHeading}</h3>
                <ul className="mt-4 grid gap-x-8 gap-y-5 sm:grid-cols-2">
                  {organisers.map((p) => (
                    <li key={p.id} className="border-s-2 border-brand-100 ps-4">
                      <p className="text-sm text-muted">{pick(p, "role", locale)}</p>
                      <p className="font-semibold text-brand-900">{pick(p, "name", locale)}</p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </section>

      {/* -------------------------------------------------------- Themes */}
      <section id="themes" aria-labelledby="themes-title" className="scroll-mt-32 bg-brand-50 py-20 md:py-24">
        <div className="container-page">
          <div className="grid gap-4 md:grid-cols-12">
            <h2 id="themes-title" className="heading-display text-2xl font-semibold text-brand-900 md:col-span-4 md:text-3xl">
              {t.home.themesHeading}
            </h2>
            <p className="max-w-[56ch] text-md text-muted md:col-span-8">{t.home.themesIntro}</p>
          </div>
          <ol className="mt-12 grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2">
            {conferenceThemes.map((theme, i) => (
              <li key={theme.id} className="flex gap-5 bg-white p-6 md:p-8">
                <span className="text-3xl font-light leading-none text-accent-500 ltr-isolate" aria-hidden="true">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <p className="pt-1 text-lg font-medium leading-snug text-brand-900">{pick(theme, "title", locale)}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* ----------------------------------------------------- Faculties */}
      <section id="faculties" aria-labelledby="faculties-title" className="scroll-mt-32 py-20 md:py-24">
        <div className="container-page">
          <div className="grid gap-4 md:grid-cols-12">
            <h2 id="faculties-title" className="heading-display text-2xl font-semibold text-brand-900 md:col-span-4 md:text-3xl">
              {t.home.facultiesHeading}
            </h2>
            <p className="max-w-[56ch] text-md text-muted md:col-span-8">{t.home.facultiesIntro}</p>
          </div>
          <ul className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {faculties.map((f) => {
              const count = themesFor(themes, f.id).length;
              return (
                <li key={f.id} className="card group relative flex flex-col p-6 transition-colors hover:border-brand-700">
                  <span className="flex size-12 items-center justify-center rounded-md bg-brand-900 text-white">
                    <FacultyIcon name={f.icon} className="size-6" strokeWidth={1.6} />
                  </span>
                  <h3 className="mt-5 text-md font-semibold leading-snug text-brand-900">{pick(f, "name", locale)}</h3>
                  <p className="mt-2 line-clamp-4 text-sm text-muted">{pick(f, "intro", locale)}</p>
                  {count > 0 && (
                    <p className="mt-4 text-sm font-medium text-verdigris-700">
                      {count === 1 ? t.home.themeCountOne : format(t.home.themeCount, { n: count })}
                    </p>
                  )}
                  <Link
                    href={`${home}/faculties/${f.slug}`}
                    className="mt-auto pt-5 text-sm font-medium text-brand-700 underline-offset-4 after:absolute after:inset-0 group-hover:underline"
                  >
                    {t.home.exploreThemes}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {/* -------------------------------------------------------- Submit */}
      <section id="submit" aria-labelledby="submit-title" className="scroll-mt-32 border-t border-line bg-brand-50 py-20 md:py-24">
        <div className="container-page">
          <div className="grid gap-6 md:grid-cols-12">
            <div className="md:col-span-5">
              <h2 id="submit-title" className="heading-display text-2xl font-semibold text-brand-900 md:text-3xl">
                {t.home.submitHeading}
              </h2>
              {deadline && (
                <p className="mt-4 inline-flex rounded-md bg-accent-100 px-3 py-1.5 text-md font-medium text-accent-700">
                  {format(t.home.deadlineIntro, { date: deadline })}
                </p>
              )}
            </div>
            <p className="max-w-[60ch] text-md text-muted md:col-span-7">{text("home.submission_intro")}</p>
          </div>

          <div className="mt-12 grid gap-5 md:grid-cols-2">
            {(
              [
                { track: t.home.abstractTrack, href: `${home}/submit/abstract`, Icon: FileText, joint: false },
                { track: t.home.projectTrack, href: `${home}/submit/project`, Icon: Users, joint: true },
              ] as const
            ).map(({ track, href, Icon, joint }) => (
              <div
                key={href}
                className={`flex flex-col rounded-md p-7 md:p-8 ${joint ? "bg-brand-900 text-white ring-2 ring-accent-500 ring-offset-2 ring-offset-brand-50" : "card"}`}
              >
                <p className={`flex items-center gap-2 text-sm font-medium ${joint ? "text-accent-300" : "text-accent-700"}`}>
                  <Icon className="size-5" strokeWidth={1.75} aria-hidden="true" />
                  {track.tag}
                </p>
                <h3 className={`mt-3 text-xl font-semibold ${joint ? "" : "text-brand-900"}`}>{track.title}</h3>
                <p className={`mt-2 text-md ${joint ? "text-brand-100" : "text-muted"}`}>{track.text}</p>
                <ul className="mb-8 mt-5 space-y-3">
                  {track.points.map((point) => (
                    <li key={point} className="flex gap-3 text-md">
                      <Check className={`mt-1 size-4 shrink-0 ${joint ? "text-accent-300" : "text-verdigris-600"}`} aria-hidden="true" />
                      <span>{format(point, { limit: joint ? settings.project_word_limit : settings.abstract_word_limit })}</span>
                    </li>
                  ))}
                </ul>
                <Link href={href} className={`btn mt-auto self-start ${joint ? "bg-white text-brand-900 hover:bg-brand-100" : "btn-accent"}`}>
                  {track.cta}
                </Link>
              </div>
            ))}
          </div>

          <div className="mt-16 grid gap-6 border-t border-line pt-12 md:grid-cols-12">
            <h3 className="text-xl font-semibold text-brand-900 md:col-span-4">{t.home.guidelinesHeading}</h3>
            <div className="md:col-span-8">
              <RichText text={text("submission.guidelines")} />
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
