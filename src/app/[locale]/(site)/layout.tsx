import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/site/SiteHeader";
import { SiteFooter } from "@/components/site/SiteFooter";
import { Brand } from "@/components/site/Brand";
import { SetupRequired } from "@/components/site/SetupRequired";
import { isLocale, pick } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";
import { getContent, getFaculties, getSettings } from "@/lib/data/public";
import { isSupabaseConfigured } from "@/lib/env";
import { contentText } from "@/lib/content";

export default async function SiteLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getDictionary(locale);
  if (!isSupabaseConfigured()) return <SetupRequired locale={locale} />;

  const [settings, faculties, content] = await Promise.all([getSettings(), getFaculties(), getContent()]);
  const navFaculties = faculties.map((f) => ({
    slug: f.slug,
    shortName: pick(f, "short_name", locale) || pick(f, "name", locale),
    name: pick(f, "name", locale),
    icon: f.icon,
  }));

  return (
    <>
      <SiteHeader
        locale={locale}
        brand={<Brand locale={locale} settings={settings} />}
        faculties={navFaculties}
        t={{
          ...t.nav,
          menu: t.common.menu,
          close: t.common.close,
          switchLanguage: t.common.switchLanguage,
          switchLanguageLabel: t.common.switchLanguageLabel,
          ctaAbstract: t.home.ctaAbstract,
          ctaProject: t.home.ctaProject,
          skipToContent: t.common.skipToContent,
          university: locale === "ar" ? settings.university_name_ar : settings.university_name_en,
        }}
        studentAccounts={settings.require_student_accounts}
        universityUrl={settings.university_url}
      />
      <main id="main" tabIndex={-1} className="outline-none">
        {children}
      </main>
      <SiteFooter
        locale={locale}
        t={t}
        settings={settings}
        faculties={faculties}
        about={contentText(content, "footer.about", locale, settings)}
      />
    </>
  );
}
