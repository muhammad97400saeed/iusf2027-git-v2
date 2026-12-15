import { notFound } from "next/navigation";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";
import { ForgotForm } from "@/components/admin/AuthForms";

export default async function ForgotPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const admin = getDictionary(locale).admin;
  const t = admin.forgot;
  return (
    <>
      <h1 className="text-2xl font-semibold text-brand-900">{t.title}</h1>
      <p className="mb-6 mt-1 text-sm text-muted">{t.text}</p>
      <ForgotForm locale={locale} t={t} emailLabel={admin.login.email} />
    </>
  );
}
