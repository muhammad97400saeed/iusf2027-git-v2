import { notFound } from "next/navigation";
import { LogOut } from "lucide-react";
import { format, isLocale, pick } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";
import { requireAdminPage } from "@/lib/auth/admin";
import { partnerFaculties } from "@/lib/auth/faculty-access";
import { PageHeader } from "@/components/admin/AdminShell";
import { ChangePasswordForm } from "@/components/admin/AccessManagers";
import { signOutEverywhere } from "@/actions/admin/auth";
import { formatDateTime } from "@/lib/format";
import { idleTimeoutMinutes, maxSessionHours } from "@/lib/auth/session";

export default async function AccountPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  const t = dict.admin;
  const { admin, db } = await requireAdminPage(locale);
  if (!admin) notFound();
  const permissions = await db.adminPermission.findMany({ orderBy: { sort_order: "asc" } });
  const mine = permissions.filter((p) => (admin.permissions as string[]).includes(p.key));
  const partners = partnerFaculties({ assignedFacultyId: admin.assigned_faculty?.id ?? null, allowedFacultyIds: admin.allowed_faculties.map((f) => f.id) });

  return (
    <>
      <PageHeader title={t.account.title} />
      <div className="grid gap-6 xl:grid-cols-2">
        <section className="card p-6" aria-labelledby="profile">
          <h2 id="profile" className="mb-4 text-lg font-semibold text-brand-900">
            {t.account.profile}
          </h2>
          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted">{t.account.name}</dt>
              <dd className="mt-1 font-medium">{admin.full_name || "—"}</dd>
            </div>
            <div>
              <dt className="text-muted">{t.account.email}</dt>
              <dd className="mt-1 font-medium ltr-isolate">{admin.email}</dd>
            </div>
            <div>
              <dt className="text-muted">{t.account.role}</dt>
              <dd className="mt-1 font-medium">{locale === "ar" ? admin.role_name_ar : admin.role_name_en}</dd>
            </div>
            <div>
              <dt className="text-muted">{t.account.lastSignIn}</dt>
              <dd className="mt-1 font-medium">{admin.last_sign_in_at ? formatDateTime(admin.last_sign_in_at, locale) : dict.common.never}</dd>
            </div>
            <div>
              <dt className="text-muted">{t.users.assignedFaculty}</dt>
              <dd className="mt-1 font-medium">{admin.assigned_faculty ? pick(admin.assigned_faculty, "name", locale) : t.users.noAssignedFaculty}</dd>
            </div>
            <div>
              <dt className="text-muted">{t.users.allowedFaculties}</dt>
              <dd className="mt-1 font-medium">
                {admin.role === "super_admin"
                  ? t.users.allowedAll
                  : admin.allowed_faculties
                      .filter((f) => partners.includes(f.id))
                      .map((f) => pick(f, "name", locale))
                      .join(locale === "ar" ? "، " : ", ") || (admin.assigned_faculty ? t.users.allowedNone : t.users.allowedNeedsAssigned)}
              </dd>
            </div>
          </dl>
          <h3 className="mb-2 mt-6 text-sm font-semibold text-brand-900">{t.account.permissions}</h3>
          <ul className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
            {mine.map((p) => (
              <li key={p.key} className="flex gap-2">
                <span aria-hidden="true" className="text-verdigris-700">✓</span>
                {locale === "ar" ? p.label_ar : p.label_en}
              </li>
            ))}
          </ul>
        </section>

        <div className="space-y-6">
          <section className="card p-6" aria-labelledby="password">
            <h2 id="password" className="mb-4 text-lg font-semibold text-brand-900">
              {t.account.changePassword}
            </h2>
            <ChangePasswordForm locale={locale} t={t} />
          </section>

          <section className="card p-6" aria-labelledby="sessions">
            <h2 id="sessions" className="mb-2 text-lg font-semibold text-brand-900">
              {t.account.sessions}
            </h2>
            <p className="text-sm text-muted">{format(t.account.timeouts, { idle: idleTimeoutMinutes(), max: maxSessionHours() })}</p>
            <p className="mt-3 text-sm">{t.account.sessionsText}</p>
            <form action={signOutEverywhere} className="mt-4">
              <input type="hidden" name="locale" value={locale} />
              <button type="submit" className="btn btn-secondary">
                <LogOut className="size-4" aria-hidden="true" />
                {t.account.signOutAll}
              </button>
            </form>
          </section>
        </div>
      </div>
    </>
  );
}
