import "@fontsource-variable/readex-pro";
import "@fontsource/newsreader/400-italic.css";
import "@fontsource/playfair-display/latin-700.css";
import "@fontsource/noto-naskh-arabic/arabic-500.css";
import "../globals.css";
import type { Metadata, Viewport } from "next";
import { notFound } from "next/navigation";
import { dirFor, isLocale, locales } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const t = getDictionary(locale);
  return {
    metadataBase: new URL(env.siteUrl),
    title: { default: t.meta.siteTitle, template: `%s — IUSF 2027` },
    description: t.meta.description,
    alternates: {
      canonical: `/${locale}`,
      languages: Object.fromEntries(locales.map((l) => [l, `/${l}`])),
    },
    openGraph: {
      title: t.meta.siteTitle,
      description: t.meta.description,
      locale: locale === "ar" ? "ar_EG" : "en_GB",
      type: "website",
    },
  };
}

export const viewport: Viewport = {
  themeColor: "#654b99",
  width: "device-width",
  initialScale: 1,
};

export default async function RootLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return (
    <html lang={locale} dir={dirFor(locale)}>
      <body className="min-h-dvh antialiased">{children}</body>
    </html>
  );
}
