"use client";

import Link from "next/link";
import { useParams } from "next/navigation";

type Strings = { title: string; text: string; back: string };

export function NotFoundContent({ strings }: { strings: { en: Strings; ar: Strings } }) {
  const params = useParams<{ locale?: string }>();
  const locale = params?.locale === "ar" ? "ar" : "en";
  const t = strings[locale];
  return (
    <div className="container-page flex min-h-[60vh] flex-col items-start justify-center gap-4 py-24">
      <p className="text-5xl font-semibold text-brand-200 ltr-isolate">404</p>
      <h1 className="text-3xl font-semibold">{t.title}</h1>
      <p className="text-md text-muted">{t.text}</p>
      <Link href={`/${locale}`} className="btn btn-primary mt-2">
        {t.back}
      </Link>
    </div>
  );
}
