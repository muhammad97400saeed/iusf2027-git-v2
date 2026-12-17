import Link from "next/link";
import { Building2, Download, EyeOff } from "lucide-react";
import { format, pick, type Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";
import { requireAdminPage } from "@/lib/auth/admin";
import { partnerFaculties } from "@/lib/auth/faculty-access";
import { cleanFilters, getReviewerOptions, listSubmissions, type SubmissionType } from "@/lib/data/admin";
import { SUBMISSION_STATUSES } from "@/lib/data/types";
import { formatDateTime } from "@/lib/format";
import { Forbidden, PageHeader } from "./AdminShell";
import { SubmissionTable, type TableRow } from "./SubmissionTable";

/** Server component shared by the abstracts and projects review pages. */
export async function SubmissionsList({
  type,
  locale,
  searchParams,
}: {
  type: SubmissionType;
  locale: Locale;
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const t = getDictionary(locale);
  const s = t.admin.submissions;
  const { db, allowed, has, admin } = await requireAdminPage(locale, ["submissions.view_all", "submissions.review"]);
  if (!allowed) return <Forbidden message={t.admin.errors.forbidden} />;
  const filters = cleanFilters(searchParams);
  const viewAll = has("submissions.view_all");
  const isReviewer = has("submissions.review");
  if (!viewAll) filters.scope = "mine";
  const can = {
    decide: has("submissions.decide"),
    assign: has("submissions.assign"),
    showReviews: viewAll && (has("submissions.assign") || has("submissions.decide") || has("reports.view")),
    isReviewer,
  };
  // The database returns only what this admin may see; the filters offer the faculties that can appear there.
  const superAdmin = admin?.role === "super_admin";
  const assigned = admin?.assigned_faculty ?? null;
  const partnerIds = partnerFaculties({ assignedFacultyId: assigned?.id ?? null, allowedFacultyIds: admin?.allowed_faculties.map((f) => f.id) ?? [] });
  const partners = admin?.allowed_faculties.filter((f) => partnerIds.includes(f.id)) ?? [];
  const faculties = superAdmin ? admin.allowed_faculties : !assigned ? [] : type === "project" ? [assigned, ...partners] : [assigned];
  const [{ total, rows, masked }, themes, reviewerOptions] = await Promise.all([
    listSubmissions(db, type, filters),
    db.theme.findMany({
      where: { faculty_id: { in: faculties.map((f) => f.id) } },
      select: { id: true, faculty_id: true, title_en: true, title_ar: true },
      orderBy: { sort_order: "asc" },
    }),
    can.assign ? getReviewerOptions(db) : [],
  ]);
  // An abstract can only go to reviewers of its own faculty; the database checks each one.
  const reviewers =
    type === "abstract" ? reviewerOptions.filter((r) => r.role === "super_admin" || faculties.some((f) => f.id === r.assigned_faculty_id)) : reviewerOptions;
  const themeGroups = faculties
    .filter((f) => !filters.faculty || f.id === filters.faculty)
    .map((f) => ({ ...f, themes: themes.filter((th) => th.faculty_id === f.id) }));
  const list = (names: string[]) => names.join(locale === "ar" ? "، " : ", ");

  const page = filters.page ?? 1;
  const pageSize = filters.pageSize ?? 25;
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  const query = (extra: Record<string, string | number | undefined>) => {
    const q = new URLSearchParams();
    const merged = { q: filters.search, faculty: filters.faculty, theme: filters.theme, status: filters.status, sort: filters.sort, scope: viewAll ? filters.scope : undefined, ...extra };
    for (const [k, v] of Object.entries(merged)) {
      if (v !== undefined && v !== "" && !(k === "sort" && v === "newest") && !(k === "scope" && v === "all")) q.set(k, String(v));
    }
    return q.toString();
  };
  const exportHref = (fmt: "csv" | "xlsx") => `/api/admin/export?${query({ type, format: fmt, locale, scope: undefined })}`;
  const canExport = viewAll && has("submissions.export");
  const base = `/${locale}/admin/${type === "project" ? "projects" : "abstracts"}`;
  const hasFilters = Boolean(filters.search || filters.faculty || filters.theme || filters.status);

  const tableRows: TableRow[] = rows.map((r) => ({
    id: r.id,
    reference: r.reference_code,
    group: r.group_name,
    title: r.title,
    faculties: list(r.faculties.map((f) => pick(f, "name", locale))),
    themes: r.themes.map((th) => pick(th, "title", locale)),
    leader: r.leader ? `${r.leader.full_name} (${r.leader.student_id})` : "",
    members: r.member_count,
    status: r.status,
    submitted: formatDateTime(r.submitted_at, locale),
    video: r.video_url,
    github: r.github_url,
    reviewers: list(r.reviewers.map((x) => x.name)),
    score: r.avg_score === null ? "—" : String(r.avg_score),
    myReview: r.my_recommendation ? t.admin.detail.recommendations[r.my_recommendation] : null,
  }));
  const scopes = (viewAll ? (isReviewer ? ["all", "mine", "unassigned"] : ["all", "unassigned"]) : []) as ("all" | "mine" | "unassigned")[];

  return (
    <>
      <PageHeader
        title={type === "project" ? s.projectsTitle : s.abstractsTitle}
        actions={
          canExport ? (
            <>
              <a href={exportHref("csv")} className="btn btn-secondary btn-sm">
                <Download className="size-4" aria-hidden="true" />
                {s.exportCsv}
              </a>
              <a href={exportHref("xlsx")} className="btn btn-secondary btn-sm">
                <Download className="size-4" aria-hidden="true" />
                {s.exportXlsx}
              </a>
            </>
          ) : undefined
        }
      />

      {scopes.length > 0 && (
        <nav className="mb-4 flex flex-wrap items-center gap-2 text-sm" aria-label={s.scopeLabel}>
          {scopes.map((sc) => (
            <Link
              key={sc}
              href={`${base}?${query({ scope: sc, page: undefined })}`}
              aria-current={filters.scope === sc ? "page" : undefined}
              className="rounded-full border border-line bg-white px-4 py-1.5 font-medium text-brand-800 hover:bg-brand-50 aria-[current=page]:border-brand-700 aria-[current=page]:bg-brand-700 aria-[current=page]:text-white"
            >
              {s.scope[sc]}
            </Link>
          ))}
        </nav>
      )}
      {!superAdmin && (
        <p className={`mb-4 flex items-start gap-2 text-sm ${faculties.length ? "text-muted" : "font-medium text-accent-700"}`} data-testid="faculty-scope">
          <Building2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {assigned ? (
            <span>
              {s.scopeNote}
              <span className="block">
                {format(s.scopeFaculties, { assigned: pick(assigned, "name", locale), faculties: list(partners.map((f) => pick(f, "name", locale))) || s.scopeNoPartners })}
              </span>
            </span>
          ) : (
            s.scopeNone
          )}
        </p>
      )}
      {masked && (
        <p className="mb-4 flex items-center gap-2 text-sm text-muted">
          <EyeOff className="size-4" aria-hidden="true" />
          {s.maskedNote}
        </p>
      )}

      <form method="get" action={base} className="card mb-6 grid gap-3 p-4 md:grid-cols-2 xl:grid-cols-[2fr_1.3fr_1.6fr_1fr_1fr_auto]">
        <label className="text-sm">
          <span className="field-label text-sm">{s.searchLabel}</span>
          <input name="q" defaultValue={filters.search ?? ""} className="input" placeholder={s.searchPlaceholder} />
        </label>
        <label className="text-sm">
          <span className="field-label text-sm">{s.facultyFilter}</span>
          <select name="faculty" defaultValue={filters.faculty ?? ""} className="input">
            <option value="">{s.allFaculties}</option>
            {faculties.map((f) => (
              <option key={f.id} value={f.id}>{pick(f, "name", locale)}</option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="field-label text-sm">{s.themeFilter}</span>
          <select name="theme" defaultValue={filters.theme ?? ""} className="input">
            <option value="">{s.allThemes}</option>
            {themeGroups.map((g) => (
              <optgroup key={g.id} label={pick(g, "name", locale)}>
                {g.themes.map((th) => (
                  <option key={th.id} value={th.id}>{pick(th, "title", locale)}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="field-label text-sm">{s.statusFilter}</span>
          <select name="status" defaultValue={filters.status ?? ""} className="input">
            <option value="">{s.allStatuses}</option>
            {SUBMISSION_STATUSES.map((st) => (
              <option key={st} value={st}>{t.statuses[st]}</option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="field-label text-sm">{s.sortLabel}</span>
          <select name="sort" defaultValue={filters.sort ?? "newest"} className="input">
            {(Object.keys(s.sort) as (keyof typeof s.sort)[]).map((k) => (
              <option key={k} value={k}>{s.sort[k]}</option>
            ))}
          </select>
        </label>
        <div className="flex items-end gap-2">
          {viewAll && filters.scope !== "all" && <input type="hidden" name="scope" value={filters.scope} />}
          <button type="submit" className="btn btn-primary">{s.applyFilters}</button>
          {hasFilters && (
            <Link href={base} className="btn btn-quiet">{s.clearFilters}</Link>
          )}
        </div>
      </form>

      {rows.length === 0 ? (
        <div className="card p-10 text-center text-muted">{hasFilters ? s.empty : superAdmin ? s.emptyAll : s.emptyScope}</div>
      ) : (
        <SubmissionTable type={type} locale={locale} rows={tableRows} t={t.admin} statuses={t.statuses} can={can} reviewers={reviewers} />
      )}

      {total > 0 && (
        <nav className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm" aria-label="Pagination">
          <p className="text-muted">{format(s.showing, { from, to, total })}</p>
          <div className="flex gap-2">
            {page > 1 && (
              <Link className="btn btn-secondary btn-sm" href={`${base}?${query({ page: page - 1 })}`}>{t.common.previous}</Link>
            )}
            {to < total && (
              <Link className="btn btn-secondary btn-sm" href={`${base}?${query({ page: page + 1 })}`}>{t.common.next}</Link>
            )}
          </div>
        </nav>
      )}
    </>
  );
}
