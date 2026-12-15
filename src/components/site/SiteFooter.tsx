import Link from "next/link";
import { ExternalLink, Mail, MapPin, Phone } from "lucide-react";
import { Brand } from "./Brand";
import { format, pick, type Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n";
import type { Faculty, SiteSettings } from "@/lib/data/types";
import { formatDateRange, formatDeadline } from "@/lib/format";

export function SiteFooter({
  locale,
  t,
  settings,
  faculties,
  about,
}: {
  locale: Locale;
  t: Dictionary;
  settings: SiteSettings;
  faculties: Faculty[];
  about: string;
}) {
  const home = `/${locale}`;
  const venue = locale === "ar" ? settings.venue_ar : settings.venue_en;
  const address = locale === "ar" ? settings.address_ar : settings.address_en;
  const hasContact = Boolean(settings.contact_email || settings.contact_phone || address);
  const social = settings.social_links.filter((s) => s.url && /^https?:\/\//i.test(s.url));
  const heading = "mb-4 text-sm font-medium text-accent-300";
  const link = "text-brand-100 hover:text-white hover:underline underline-offset-4";

  return (
    <footer className="mt-24 bg-brand-950 text-brand-100">
      <div className="container-page grid gap-10 py-14 md:grid-cols-2 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <Brand locale={locale} settings={settings} tone="light" />
          <p className="mt-5 max-w-sm text-sm leading-relaxed text-brand-200">{about}</p>
          <dl className="mt-6 space-y-2 text-sm">
            <div className="flex gap-2">
              <dt className="text-brand-200">{t.footer.dates}:</dt>
              <dd className="text-white">{formatDateRange(settings.start_date, settings.end_date, locale)}</dd>
            </div>
            {settings.abstract_deadline && (
              <div className="flex gap-2">
                <dt className="text-brand-200">{t.footer.deadline}:</dt>
                <dd className="text-white">{formatDeadline(settings.abstract_deadline, locale)}</dd>
              </div>
            )}
            {venue && (
              <div className="flex gap-2">
                <dt className="text-brand-200">{t.footer.venue}:</dt>
                <dd className="text-white">{venue}</dd>
              </div>
            )}
          </dl>
        </div>

        <nav aria-label={t.footer.faculties} className="lg:col-span-3">
          <h2 className={heading}>{t.footer.faculties}</h2>
          <ul className="space-y-2 text-sm">
            {faculties.map((f) => (
              <li key={f.id}>
                <Link href={`${home}/faculties/${f.slug}`} className={link}>
                  {pick(f, "name", locale)}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label={t.footer.submissions} className="lg:col-span-2">
          <h2 className={heading}>{t.footer.submissions}</h2>
          <ul className="space-y-2 text-sm">
            <li>
              <Link href={`${home}/submit/abstract`} className={link}>
                {t.home.ctaAbstract}
              </Link>
            </li>
            <li>
              <Link href={`${home}/submit/project`} className={link}>
                {t.home.ctaProject}
              </Link>
            </li>
            <li>
              <Link href={`${home}#submit`} className={link}>
                {t.home.guidelinesHeading}
              </Link>
            </li>
            <li>
              <Link href={`${home}/track`} className={link}>
                {t.nav.track}
              </Link>
            </li>
          </ul>
        </nav>

        <div className="lg:col-span-3">
          {hasContact && (
            <>
              <h2 className={heading}>{t.footer.contact}</h2>
              <ul className="space-y-3 text-sm">
                {settings.contact_email && (
                  <li className="flex items-center gap-2">
                    <Mail className="size-4 shrink-0 text-brand-200" aria-hidden="true" />
                    <a href={`mailto:${settings.contact_email}`} className={link}>
                      {settings.contact_email}
                    </a>
                  </li>
                )}
                {settings.contact_phone && (
                  <li className="flex items-center gap-2">
                    <Phone className="size-4 shrink-0 text-brand-200" aria-hidden="true" />
                    <a href={`tel:${settings.contact_phone.replace(/[^+\d]/g, "")}`} className={`${link} ltr-isolate`}>
                      {settings.contact_phone}
                    </a>
                  </li>
                )}
                {address && (
                  <li className="flex items-start gap-2">
                    <MapPin className="mt-0.5 size-4 shrink-0 text-brand-200" aria-hidden="true" />
                    <span>{address}</span>
                  </li>
                )}
              </ul>
            </>
          )}
          {social.length > 0 && (
            <>
              <h2 className={`${heading} ${hasContact ? "mt-8" : ""}`}>{t.footer.follow}</h2>
              <ul className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
                {social.map((s) => (
                  <li key={s.url}>
                    <a href={s.url} target="_blank" rel="noopener noreferrer" className={`${link} inline-flex items-center gap-1`}>
                      {s.platform}
                      <ExternalLink className="size-3.5" aria-hidden="true" />
                    </a>
                  </li>
                ))}
              </ul>
            </>
          )}
          {settings.university_url && (
            <a
              href={settings.university_url}
              target="_blank"
              rel="noopener noreferrer"
              className={`${link} mt-8 inline-flex items-center gap-1 text-sm`}
            >
              {t.footer.universitySite}
              <ExternalLink className="size-3.5" aria-hidden="true" />
            </a>
          )}
        </div>
      </div>
      <div className="border-t border-brand-800">
        <div className="container-page flex flex-col gap-2 py-5 text-xs text-brand-200 sm:flex-row sm:items-center sm:justify-between">
          <p>{format(t.footer.rights, { year: new Date().getFullYear() })}</p>
          <Link href={`${home}/admin`} className="hover:text-white">
            {t.footer.admin}
          </Link>
        </div>
      </div>
    </footer>
  );
}
