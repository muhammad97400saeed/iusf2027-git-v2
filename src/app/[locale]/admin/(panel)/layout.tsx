import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { isLocale, format } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";
import { requireAdminPage } from "@/lib/auth/admin";
import { AdminShell } from "@/components/admin/AdminShell";
import { ResetForm } from "@/components/admin/AuthForms";
import { signOut } from "@/actions/admin/auth";

export const metadata: Metadata = { robots: { index: false, follow: false } };

function Gate({ children }: { children: React.ReactNode }) {
  return (
    <main id="main" className="flex min-h-dvh items-center justify-center bg-brand-950 px-4 py-10">
      <div className="w-full max-w-md rounded-md bg-white p-8">{children}</div>
    </main>
  );
}

export default async function PanelLayout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDictionary(locale);
  const ctx = await requireAdminPage(locale);
  const signOutForm = (
    <form action={signOut} className="mt-6">
      <input type="hidden" name="locale" value={locale} />
      <button type="submit" className="btn btn-secondary">{t.common.signOut}</button>
    </form>
  );

  // Signed in, but not an (active) admin.
  if (!ctx.admin) {
    return (
      <Gate>
        <h1 className="text-xl font-semibold text-brand-900">{t.admin.noAccess.title}</h1>
        <p className="mt-3 text-sm text-muted">{format(t.admin.noAccess.text, { email: ctx.user?.email ?? "" })}</p>
        {signOutForm}
      </Gate>
    );
  }

  // Created with a temporary password: nothing else until it is changed.
  if (ctx.admin.must_change_password) {
    return (
      <Gate>
        <h1 className="text-xl font-semibold text-brand-900">{t.admin.forcePassword.title}</h1>
        <p className="mb-6 mt-3 text-sm text-muted">{t.admin.forcePassword.text}</p>
        <ResetForm locale={locale} t={t.admin.reset} continueHref={`/${locale}/admin`} />
        {signOutForm}
      </Gate>
    );
  }

  return (
    <AdminShell
      locale={locale}
      permissions={ctx.admin.permissions}
      roleName={locale === "ar" ? ctx.admin.role_name_ar : ctx.admin.role_name_en}
      name={ctx.admin.full_name || ctx.admin.email}
      t={t.admin}
      common={t.common}
      signOutAction={signOut}
    >
      {children}
    </AdminShell>
  );
}
