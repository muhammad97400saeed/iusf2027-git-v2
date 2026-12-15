import type { Locale } from "@/lib/i18n/config";

/** Shown instead of the site when the Supabase or database environment variables are missing. */
export function SetupRequired({ locale }: { locale: Locale }) {
  return (
    <main id="main" className="container-page py-24">
      <div className="card max-w-2xl p-8">
        <h1 className="text-2xl font-semibold">
          {locale === "ar" ? "الموقع يحتاج إلى الإعداد" : "This site needs to be configured"}
        </h1>
        <p className="mt-4 text-muted">
          Set <code className="rounded bg-brand-50 px-1">NEXT_PUBLIC_SUPABASE_URL</code>,{" "}
          <code className="rounded bg-brand-50 px-1">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>,{" "}
          <code className="rounded bg-brand-50 px-1">DATABASE_URL</code> and{" "}
          <code className="rounded bg-brand-50 px-1">SUPABASE_SERVICE_ROLE_KEY</code>, then restart. See DEPLOYMENT_GUIDE.md.
        </p>
      </div>
    </main>
  );
}
