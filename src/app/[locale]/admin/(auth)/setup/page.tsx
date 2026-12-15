import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";
import { setupAvailable } from "@/lib/auth/setup";
import { SetupForm } from "@/components/admin/AuthForms";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * One-time creation of the first Super Admin. Answers 404 unless
 * ADMIN_SETUP_TOKEN is set and no active Super Admin exists.
 */
export default async function SetupPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  if (!(await setupAvailable())) notFound();
  const t = getDictionary(locale).admin;
  return (
    <>
      <h1 className="text-2xl font-semibold text-brand-900">{t.setup.title}</h1>
      <p className="mb-6 mt-2 text-sm text-muted">{t.setup.intro}</p>
      <SetupForm locale={locale} t={t.setup} reset={t.reset} />
    </>
  );
}
