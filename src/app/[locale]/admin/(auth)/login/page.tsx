import { notFound, redirect } from "next/navigation";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";
import { getAdminContext } from "@/lib/auth/admin";
import { LoginForm } from "@/components/admin/AuthForms";

export default async function LoginPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ next?: string; reason?: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDictionary(locale).admin.login;
  const { next, reason } = await searchParams;
  const notice = reason === "idle" ? t.idle : reason === "expired" ? t.expired : reason === "signed_out" ? t.signedOut : null;
  const ctx = await getAdminContext();
  if (ctx.admin) redirect(`/${locale}/admin`);
  return (
    <>
      <h1 className="text-2xl font-semibold text-brand-900">{t.title}</h1>
      <p className="mb-6 mt-1 text-sm text-muted">{t.subtitle}</p>
      {notice && (
        <p className="mb-5 rounded-md bg-brand-50 px-3 py-2 text-sm font-medium text-brand-900" role="status">
          {notice}
        </p>
      )}
      <LoginForm locale={locale} next={typeof next === "string" ? next : ""} t={t} />
    </>
  );
}
