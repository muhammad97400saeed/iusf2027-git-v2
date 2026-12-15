import Link from "next/link";
import { notFound } from "next/navigation";
import { format, isLocale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";
import { requireAdminPage } from "@/lib/auth/admin";
import { getAudit } from "@/lib/data/admin";
import { formatDateTime } from "@/lib/format";
import { Forbidden, PageHeader } from "@/components/admin/AdminShell";

function details(d: Record<string, unknown>) {
  return Object.entries(d)
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(", ") : typeof v === "object" && v !== null ? JSON.stringify(v) : String(v)}`)
    .join("; ");
}

export default async function AuditPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ action?: string; page?: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  const t = dict.admin.audit;
  const { supabase, allowed } = await requireAdminPage(locale, "audit.view");
  if (!allowed) return <Forbidden message={dict.admin.errors.forbidden} />;
  const sp = await searchParams;
  const actions = Object.keys(t.actions) as (keyof typeof t.actions)[];
  const action = actions.includes(sp.action as keyof typeof t.actions) ? (sp.action as string) : null;
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const { total, rows } = await getAudit(supabase, page, action);
  const base = `/${locale}/admin/audit`;
  const href = (p: number) => `${base}?${new URLSearchParams({ ...(action ? { action } : {}), page: String(p) })}`;
  const label = (a: string) => (t.actions as Record<string, string>)[a] ?? a;
  const from = total === 0 ? 0 : (page - 1) * 50 + 1;
  const to = Math.min(total, page * 50);

  return (
    <>
      <PageHeader title={t.title} intro={t.intro} />
      <form method="get" action={base} className="card mb-6 flex flex-wrap items-end gap-3 p-4">
        <label className="text-sm">
          <span className="field-label text-sm">{t.filter}</span>
          <select name="action" defaultValue={action ?? ""} className="input min-w-64">
            <option value="">{t.allActions}</option>
            {actions.map((a) => (
              <option key={a} value={a}>
                {label(a)}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="btn btn-primary">
          {dict.admin.submissions.applyFilters}
        </button>
      </form>

      {rows.length === 0 ? (
        <p className="card p-10 text-center text-muted">{t.empty}</p>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-line text-muted">
                <th scope="col" className="px-4 py-3 text-start font-medium">{t.time}</th>
                <th scope="col" className="px-4 py-3 text-start font-medium">{t.actor}</th>
                <th scope="col" className="px-4 py-3 text-start font-medium">{t.action}</th>
                <th scope="col" className="px-4 py-3 text-start font-medium">{t.target}</th>
                <th scope="col" className="px-4 py-3 text-start font-medium">{t.details}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-line align-top last:border-0">
                  <td className="whitespace-nowrap px-4 py-3 text-muted">{formatDateTime(r.created_at, locale)}</td>
                  <td className="px-4 py-3 ltr-isolate">{r.actor_email ?? t.system}</td>
                  <td className="px-4 py-3 font-medium">{label(r.action)}</td>
                  <td className="px-4 py-3 ltr-isolate">{r.target ?? "—"}</td>
                  <td className="max-w-md px-4 py-3 text-muted ltr-isolate">{details(r.details) || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {total > 0 && (
        <nav className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm" aria-label="Pagination">
          <p className="text-muted">{format(dict.admin.submissions.showing, { from, to, total })}</p>
          <div className="flex gap-2">
            {page > 1 && <Link className="btn btn-secondary btn-sm" href={href(page - 1)}>{dict.common.previous}</Link>}
            {to < total && <Link className="btn btn-secondary btn-sm" href={href(page + 1)}>{dict.common.next}</Link>}
          </div>
        </nav>
      )}
    </>
  );
}
