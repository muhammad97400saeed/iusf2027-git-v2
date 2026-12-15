import { notFound } from "next/navigation";
import { isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";
import { requireAdminPage } from "@/lib/auth/admin";
import { Forbidden, PageHeader } from "@/components/admin/AdminShell";
import { LogoField, SettingsForm } from "@/components/admin/Editors";
import { getSettings } from "@/lib/data/public";
import { toCairoLocalInput } from "@/lib/format";

export default async function SettingsAdmin({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDictionary(locale).admin;
  const { allowed, has } = await requireAdminPage(locale, "settings.manage");
  if (!allowed) return <Forbidden message={t.errors.forbidden} />;
  const settings = await getSettings();
  return (
    <>
      <PageHeader title={t.settings.title} />
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <SettingsForm
            locale={locale}
            settings={settings}
            deadlines={{ abstract: toCairoLocalInput(settings.abstract_deadline), project: toCairoLocalInput(settings.project_deadline) }}
            t={t}
            canStudentSettings={has("users.manage")}
          />
        </div>
        <section className="card h-fit space-y-6 p-6" aria-labelledby="branding">
          <h2 id="branding" className="text-lg font-semibold text-brand-900">{t.settings.sections.branding}</h2>
          <p className="text-sm text-muted">{t.settings.fields.logoHint}</p>
          <LogoField locale={locale} column="logo_url" label={t.settings.fields.logo} url={settings.logo_url} t={t} />
          <LogoField locale={locale} column="logo_light_url" label={t.settings.fields.logoLight} url={settings.logo_light_url} t={t} />
        </section>
      </div>
    </>
  );
}
