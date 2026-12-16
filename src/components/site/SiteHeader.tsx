"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ExternalLink, LogIn, Menu, Search, UserRound, X } from "lucide-react";
import { FacultyIcon } from "@/components/ui/FacultyIcon";
import { LanguageSwitcher } from "./LanguageSwitcher";
import type { Locale } from "@/lib/i18n/config";

export interface NavFaculty {
  slug: string;
  shortName: string;
  name: string;
  icon: string;
}

export interface HeaderStrings {
  about: string;
  themes: string;
  faculties: string;
  submit: string;
  facultyTabs: string;
  main: string;
  menu: string;
  close: string;
  switchLanguage: string;
  switchLanguageLabel: string;
  ctaAbstract: string;
  ctaProject: string;
  skipToContent: string;
  track: string;
  account: string;
  signIn: string;
  university: string;
}

export function SiteHeader({
  locale,
  brand,
  faculties,
  t,
  studentAccounts = false,
  universityUrl,
}: {
  locale: Locale;
  brand: React.ReactNode;
  faculties: NavFaculty[];
  t: HeaderStrings;
  /** Show "My submissions" (student accounts switched on by a Super Admin). */
  studentAccounts?: boolean;
  universityUrl?: string | null;
}) {
  const pathname = usePathname() ?? "";
  const [open, setOpen] = useState(false);
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    // Close the menu after navigation (state derived during render, no effect needed).
    setLastPath(pathname);
    setOpen(false);
  }
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const home = `/${locale}`;
  const links = [
    { href: `${home}#about`, label: t.about },
    { href: `${home}#themes`, label: t.themes },
    { href: `${home}/faculties`, label: t.faculties },
    { href: `${home}#submit`, label: t.submit },
  ];
  const isActive = (slug: string) =>
    pathname.startsWith(`${home}/faculties/${slug}`);

  return (
    <>
      <a
        href="#main"
        className="sr-only rounded-md bg-brand-900 px-4 py-2 text-white focus:not-sr-only focus:absolute focus:start-3 focus:top-3 focus:z-50"
      >
        {t.skipToContent}
      </a>
      {/* University utility bar, as on iu.edu.eg */}
      <div className="bg-brand-700 text-white">
        <div className="container-page flex h-10 items-center justify-between gap-2 text-sm sm:gap-3">
          {universityUrl ? (
            <a
              href={universityUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-w-0 items-center gap-1.5 text-xs hover:underline sm:text-sm"
            >
              <span className="truncate">{t.university}</span>
              <ExternalLink className="hidden size-3.5 shrink-0 sm:block" aria-hidden="true" />
            </a>
          ) : (
            <span className="truncate text-xs sm:text-sm">{t.university}</span>
          )}
          <div className="flex shrink-0 items-center sm:gap-1">
            <Link
              href={`${home}/track`}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-sm px-2 font-medium hover:bg-white/10"
            >
              <Search className="size-4" aria-hidden="true" />
              <span className="hidden sm:inline">{t.track}</span>
              <span className="sr-only sm:hidden">{t.track}</span>
            </Link>
            {studentAccounts && (
              <Link
                href={`${home}/account`}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-sm px-2 font-medium hover:bg-white/10"
              >
                <UserRound className="size-4" aria-hidden="true" />
                <span className="hidden sm:inline">{t.account}</span>
                <span className="sr-only sm:hidden">{t.account}</span>
              </Link>
            )}
            <LanguageSwitcher
              locale={locale}
              label={t.switchLanguage}
              ariaLabel={t.switchLanguageLabel}
              className="!min-h-9 !rounded-sm !px-2 !text-white hover:!bg-white/10"
            />
            <Link
              href={`${home}/admin`}
              prefetch={false}
              className="ms-1 inline-flex min-h-8 items-center gap-1.5 whitespace-nowrap rounded-sm bg-white px-3 font-medium text-brand-800 hover:bg-brand-100"
            >
              <LogIn className="size-4 rtl:-scale-x-100" aria-hidden="true" />
              {t.signIn}
            </Link>
          </div>
        </div>
      </div>
      <header className="sticky top-0 z-40 border-b border-line bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85">
        <div className="container-page flex h-16 items-center justify-between gap-4">
          {brand}
          <nav
            aria-label={t.main}
            className="hidden items-center gap-1 lg:flex"
          >
            {links.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className="rounded-md px-3 py-2 text-[0.95rem] text-ink hover:bg-brand-50"
              >
                {l.label}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-1 sm:gap-2">
            <Link
              href={`${home}/submit/abstract`}
              className="btn btn-accent btn-sm hidden md:inline-flex"
            >
              {t.ctaAbstract}
            </Link>
            <Link
              href={`${home}/submit/project`}
              className="btn btn-primary btn-sm hidden xl:inline-flex"
            >
              {t.ctaProject}
            </Link>
            <button
              type="button"
              className="inline-flex size-10 items-center justify-center rounded-md text-brand-900 hover:bg-brand-50 lg:hidden"
              aria-expanded={open}
              aria-controls="mobile-menu"
              onClick={() => setOpen((v) => !v)}
            >
              {open ? (
                <X className="size-6" aria-hidden="true" />
              ) : (
                <Menu className="size-6" aria-hidden="true" />
              )}
              <span className="sr-only">{open ? t.close : t.menu}</span>
            </button>
          </div>
        </div>

        {/* Eight faculty tabs (one page per faculty) */}
        <nav
          aria-label={t.facultyTabs}
          className="hidden border-t border-line md:block"
        >
          <ul className="container-page flex gap-1 overflow-x-auto [scrollbar-width:none]">
            {faculties.map((f) => {
              const active = isActive(f.slug);
              return (
                <li key={f.slug} className="shrink-0">
                  <Link
                    href={`${home}/faculties/${f.slug}`}
                    aria-current={active ? "page" : undefined}
                    title={f.name}
                    className={`relative flex h-11 items-center gap-2 px-3 text-sm transition-colors ${
                      active
                        ? "font-medium text-brand-800"
                        : "text-muted hover:text-brand-800"
                    }`}
                  >
                    <FacultyIcon
                      name={f.icon}
                      className="size-4"
                      strokeWidth={1.75}
                    />
                    {f.shortName}
                    <span
                      aria-hidden="true"
                      className={`absolute inset-x-3 bottom-0 h-0.5 rounded-full ${active ? "bg-accent-500" : "bg-transparent"}`}
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        {open && (
          <div
            id="mobile-menu"
            className="absolute inset-x-0 top-full z-40 h-[calc(100dvh-6.5rem)] overflow-y-auto border-t border-line bg-white lg:hidden"
          >
            <div className="container-page space-y-8 py-6">
              <nav aria-label={t.main}>
                <ul className="grid gap-1">
                  {links.map((l) => (
                    <li key={l.href}>
                      <Link
                        href={l.href}
                        onClick={() => setOpen(false)}
                        className="block rounded-md px-3 py-3 text-lg hover:bg-brand-50"
                      >
                        {l.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
              <nav aria-label={t.facultyTabs}>
                <ul className="grid gap-1 border-t border-line pt-6">
                  {faculties.map((f) => (
                    <li key={f.slug}>
                      <Link
                        href={`${home}/faculties/${f.slug}`}
                        aria-current={isActive(f.slug) ? "page" : undefined}
                        onClick={() => setOpen(false)}
                        className="flex items-center gap-3 rounded-md px-3 py-2.5 hover:bg-brand-50 aria-[current=page]:bg-brand-50 aria-[current=page]:font-medium"
                      >
                        <FacultyIcon
                          name={f.icon}
                          className="size-5 text-brand-700"
                          strokeWidth={1.75}
                        />
                        {f.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
              <div className="grid gap-3 border-t border-line pt-6 sm:grid-cols-2">
                <Link
                  href={`${home}/submit/abstract`}
                  className="btn btn-accent"
                  onClick={() => setOpen(false)}
                >
                  {t.ctaAbstract}
                </Link>
                <Link
                  href={`${home}/submit/project`}
                  className="btn btn-primary"
                  onClick={() => setOpen(false)}
                >
                  {t.ctaProject}
                </Link>
                <Link
                  href={`${home}/track`}
                  className="btn btn-quiet"
                  onClick={() => setOpen(false)}
                >
                  {t.track}
                </Link>
                <Link
                  href={`${home}/admin`}
                  prefetch={false}
                  className="btn btn-secondary"
                  onClick={() => setOpen(false)}
                >
                  <LogIn className="size-4 rtl:-scale-x-100" aria-hidden="true" />
                  {t.signIn}
                </Link>
              </div>
            </div>
          </div>
        )}
      </header>
    </>
  );
}
