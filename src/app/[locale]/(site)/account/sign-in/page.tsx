import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";
import { getSettings } from "@/lib/data/public";
import { createSessionClient } from "@/lib/supabase/server";
import { StudentSignIn } from "@/components/account/StudentSignIn";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Student sign-in by e-mailed one-time code — only when a Super Admin enabled student accounts. */
export default async function StudentSignInPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const settings = await getSettings();
  if (!settings.require_student_accounts) notFound();
  const t = getDictionary(locale).account;
  const sp = await searchParams;
  const next = new RegExp(`^/${locale}/(account|submit/(abstract|project))$`).test(sp.next ?? "") ? (sp.next as string) : `/${locale}/account`;
  const { data } = await (await createSessionClient()).auth.getUser();
  if (data.user) redirect(next);
  return (
    <div className="bg-brand-50 py-12 md:py-16">
      <div className="container-page max-w-lg">
        <div className="card p-7 sm:p-9">
          <h1 className="text-2xl font-semibold text-brand-900">{t.signInTitle}</h1>
          <p className="mb-6 mt-2 text-sm text-muted">{t.signInIntro}</p>
          <StudentSignIn locale={locale} next={next} domain={settings.student_email_domain} linkError={sp.error === "link"} t={t} />
        </div>
      </div>
    </div>
  );
}
