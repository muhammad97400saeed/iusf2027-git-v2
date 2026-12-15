import Link from "next/link";
import { notFound } from "next/navigation";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";
import { getSettings } from "@/lib/data/public";
import { LanguageSwitcher } from "@/components/site/LanguageSwitcher";

export default async function AuthLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDictionary(locale);
  const settings = await getSettings();
  return (
    <div className="flex min-h-dvh flex-col bg-brand-950">
      <div className="flex items-center justify-between p-4 sm:p-6">
        <Link href={`/${locale}`} className="text-lg font-semibold text-white ltr-isolate">
          {settings.short_name}
        </Link>
        <LanguageSwitcher locale={locale} label={t.common.switchLanguage} ariaLabel={t.common.switchLanguageLabel} className="!text-white hover:!bg-brand-800" />
      </div>
      <main id="main" className="flex flex-1 items-start justify-center px-4 pb-16 pt-6 sm:items-center">
        <div className="w-full max-w-md rounded-lg bg-white p-7 shadow-sm sm:p-9">{children}</div>
      </main>
    </div>
  );
}
