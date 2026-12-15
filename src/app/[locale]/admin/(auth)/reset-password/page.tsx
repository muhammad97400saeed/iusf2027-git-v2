import Link from "next/link";
import { notFound } from "next/navigation";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";
import { getAdminContext } from "@/lib/auth/admin";
import { ResetForm } from "@/components/admin/AuthForms";

export default async function ResetPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDictionary(locale).admin;
  const ctx = await getAdminContext();
  return (
    <>
      <h1 className="mb-6 text-2xl font-semibold text-brand-900">{t.reset.title}</h1>
      {ctx.user ? (
        <ResetForm locale={locale} t={t.reset} />
      ) : (
        <div className="space-y-5">
          <p className="rounded-md bg-danger-50 px-3 py-2 text-sm text-danger-700">{t.reset.expired}</p>
          <Link href={`/${locale}/admin/forgot-password`} className="btn btn-primary w-full">
            {t.forgot.submit}
          </Link>
        </div>
      )}
    </>
  );
}
