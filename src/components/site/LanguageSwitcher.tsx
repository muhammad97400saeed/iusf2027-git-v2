"use client";

import { usePathname } from "next/navigation";
import { Globe } from "lucide-react";
import { otherLocale, type Locale } from "@/lib/i18n/config";

/**
 * Switches between /en/... and /ar/... for the same page. A full page load is
 * used so <html lang/dir> change cleanly; forms keep their input because they
 * save a draft to sessionStorage on every change.
 */
export function LanguageSwitcher({
  locale,
  label,
  ariaLabel,
  className = "",
}: {
  locale: Locale;
  label: string;
  ariaLabel: string;
  className?: string;
}) {
  const pathname = usePathname() ?? `/${locale}`;
  const target = otherLocale(locale);
  const href = pathname.replace(/^\/(en|ar)(?=\/|$)/, `/${target}`);
  return (
    <a
      href={href}
      hrefLang={target}
      lang={target}
      title={ariaLabel}
      className={`inline-flex min-h-10 items-center gap-2 rounded-md px-3 text-sm font-medium text-brand-800 hover:bg-brand-50 ${className}`}
      onClick={(event) => {
        event.preventDefault();
        window.dispatchEvent(new Event("iusf:save-draft"));
        window.location.assign(href + window.location.search + window.location.hash);
      }}
    >
      <Globe className="size-4" aria-hidden="true" />
      <span>{label}</span>
    </a>
  );
}
