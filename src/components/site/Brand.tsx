"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { env } from "@/lib/env";
import type { Locale } from "@/lib/i18n/config";
import type { SiteSettings } from "@/lib/data/types";

/**
 * A logo uploaded to this site's own Supabase Storage bucket can go through the
 * Next.js image optimizer (next.config.ts allows exactly this path), which
 * serves it resized to the header size and as WebP/AVIF instead of the full
 * upload. Any other URL is shown as uploaded.
 */
function isOptimizable(url: string): boolean {
  if (!env.supabaseUrl) return false;
  try {
    const u = new URL(url);
    return u.origin === new URL(env.supabaseUrl).origin && u.pathname.startsWith("/storage/v1/object/public/");
  } catch {
    return false;
  }
}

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
  // optimized → (optimizer fails) raw → (original fails) failed: text fallback.
  const [stage, setStage] = useState<"optimized" | "raw" | "failed">("optimized");
  const university = locale === "ar" ? settings.university_name_ar : settings.university_name_en;
  const logo = tone === "light" ? settings.logo_light_url ?? settings.logo_url : settings.logo_url;
  const text = tone === "light" ? "text-white" : "text-ink";
  const sub = tone === "light" ? "text-brand-200" : "text-muted";
  const logoClass = "h-9 w-auto max-w-[9.5rem] object-contain sm:h-10 sm:max-w-[11rem]";
  return (
    <Link href={`/${locale}`} className={`flex items-center gap-3 ${text}`}>
      {logo && stage !== "failed" ? (
        stage === "optimized" && isOptimizable(logo) ? (
          <Image
            src={logo}
            alt={university}
            // Intrinsic size only sets the aspect ratio placeholder; CSS sets the
            // rendered size and the loaded image's own ratio takes over.
            width={352}
            height={105}
            sizes="(min-width: 640px) 176px, 152px"
            className={logoClass}
            referrerPolicy="no-referrer"
            // Header logo is above the fold; the footer one (light) can wait.
            loading={tone === "light" ? "lazy" : "eager"}
            onError={() => setStage("raw")}
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={logo}
            alt={university}
            className={logoClass}
            referrerPolicy="no-referrer"
            onError={() => setStage("failed")}
          />
        )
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
