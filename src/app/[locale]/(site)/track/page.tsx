import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";
import { getSettings } from "@/lib/data/public";
import { TrackForm } from "@/components/track/TrackForm";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  return { title: getDictionary(locale).track.title, robots: { index: false, follow: true } };
}

export default async function TrackPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDictionary(locale);
  const settings = await getSettings();
  return (
    <div className="bg-brand-50 pb-16">
      <div className="border-b border-line bg-white">
        <div className="container-page py-10 md:py-12">
          <h1 className="text-3xl font-semibold text-brand-900 md:text-4xl">{t.track.title}</h1>
          <p className="mt-3 max-w-[62ch] text-md text-muted">{t.track.intro}</p>
        </div>
      </div>
      <div className="container-page max-w-3xl py-10">
        {settings.tracking_enabled ? (
          <TrackForm locale={locale} t={t.track} statuses={t.statuses} />
        ) : (
          <p className="card p-8 text-muted" role="status">
            {t.track.errors.tracking_disabled}
          </p>
        )}
      </div>
    </div>
  );
}
