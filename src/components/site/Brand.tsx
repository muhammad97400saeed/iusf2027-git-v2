"use client";

import Link from "next/link";
import { useState } from "react";
import type { Locale } from "@/lib/i18n/config";
import type { SiteSettings } from "@/lib/data/types";

/**
 * University identity + forum mark. Shows the official Innovation University
 * logo (Settings → University logo; defaults to the logo published on
 * iu.edu.eg). If the image cannot load, the university name is set as text —
 * no logo is ever redrawn or invented.
 */
export function Brand({
  locale,
  settings,
  tone = "dark",
}: {
  locale: Locale;
  settings: Pick<SiteSettings, "university_name_en" | "university_name_ar" | "logo_url" | "logo_light_url" | "short_name">;
  tone?: "dark" | "light";
}) {
  const [failed, setFailed] = useState(false);
  const university = locale === "ar" ? settings.university_name_ar : settings.university_name_en;
  const logo = tone === "light" ? settings.logo_light_url ?? settings.logo_url : settings.logo_url;
  const text = tone === "light" ? "text-white" : "text-ink";
  const sub = tone === "light" ? "text-brand-200" : "text-muted";
  return (
    <Link href={`/${locale}`} className={`flex items-center gap-3 ${text}`}>
      {logo && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={logo}
          alt={university}
          className="h-9 w-auto max-w-[9.5rem] object-contain sm:h-10 sm:max-w-[11rem]"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className={`hidden text-sm leading-tight sm:block ${sub}`}>
          {university.split(" ").length > 1 && locale === "en" ? (
            <>
              {university.split(" ").slice(0, -1).join(" ")}
              <br />
              {university.split(" ").slice(-1)}
            </>
          ) : (
            university
          )}
        </span>
      )}
      <span className={`h-8 w-px ${tone === "light" ? "bg-white/25" : "bg-line"} hidden sm:block`} aria-hidden="true" />
      <span className="text-lg font-bold tracking-tight ltr-isolate">{settings.short_name}</span>
    </Link>
  );
}
