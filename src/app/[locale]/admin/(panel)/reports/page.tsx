import { notFound } from "next/navigation";
import { isLocale, pick, type Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";
import { requireAdminPage } from "@/lib/auth/admin";
import { getReports } from "@/lib/data/admin";
import { RECOMMENDATIONS, SUBMISSION_STATUSES, type SubmissionStatus } from "@/lib/data/types";
import { Forbidden, PageHeader } from "@/components/admin/AdminShell";
import { StatusBadge } from "@/components/admin/StatusBadge";

const sum = (o: Partial<Record<string, number>>) => Object.values(o).reduce<number>((a, b) => a + (b ?? 0), 0);

function Table({ caption, head, rows, numericFrom = 1 }: { caption: string; head: React.ReactNode[]; rows: React.ReactNode[][]; numericFrom?: number }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-line text-muted">
            {head.map((h, i) => (
              <th key={i} scope="col" className={`whitespace-nowrap px-3 py-2 font-medium ${i >= numericFrom ? "text-end" : "text-start"}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-line last:border-0">
              {r.map((c, j) =>
                j === 0 ? (
                  <th key={j} scope="row" className="px-3 py-2.5 text-start font-normal">
                    {c}
                  </th>
                ) : (
                  <td key={j} className={`px-3 py-2.5 tabular-nums ${j >= numericFrom ? "text-end" : ""}`}>
                    {c}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Card({ id, title, children, className = "" }: { id: string; title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`card p-6 ${className}`} aria-labelledby={id}>
      <h2 id={id} className="mb-4 text-lg font-semibold text-brand-900">
        {title}
      </h2>
      {children}
    </section>
  );
}

export default async function ReportsPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  const t = dict.admin.reports;
  const { db, allowed } = await requireAdminPage(locale, "reports.view");
  if (!allowed) return <Forbidden message={dict.admin.errors.forbidden} />;
  const r = await getReports(db);
  const L = locale as Locale;
  const statusCols = SUBMISSION_STATUSES as SubmissionStatus[];
  const themes = [...r.themes].sort((a, b) => b.abstracts + b.projects - (a.abstracts + a.projects));
  const lang = (k: string) => (r.languages.abstract[k] ?? 0) + (r.languages.project[k] ?? 0);

  return (
    <>
      <PageHeader title={t.title} intro={t.intro} />
      <div className="grid gap-6">
        <Card id="faculty-status" title={t.facultyStatus}>
          <Table
            caption={t.facultyStatus}
            head={[t.faculty, t.abstracts, t.projects, ...statusCols.map((s) => <StatusBadge key={s} status={s} label={dict.statuses[s]} />)]}
            rows={r.faculty_status.map((f) => [
              pick(f, "name", L),
              sum(f.abstracts),
              sum(f.projects),
              ...statusCols.map((s) => (f.abstracts[s] ?? 0) + (f.projects[s] ?? 0)),
            ])}
          />
        </Card>

        <Card id="themes" title={t.themes}>
          <p className="mb-3 text-sm text-muted">{t.themesNote}</p>
          <Table
            caption={t.themes}
            numericFrom={2}
            head={[t.theme, t.faculty, t.abstracts, t.projects, t.total]}
            rows={themes.map((th) => [
              pick(th, "title", L),
              th.is_conference ? t.conferenceTheme : (L === "ar" ? th.faculty_ar : th.faculty_en) ?? "",
              th.abstracts,
              th.projects,
              th.abstracts + th.projects,
            ])}
          />
        </Card>

        <div className="grid gap-6 lg:grid-cols-3">
          <Card id="languages" title={t.languages}>
            <Table
              caption={t.languages}
              head={["", t.abstracts, t.projects]}
              rows={[
                [t.english, r.languages.abstract.en ?? 0, r.languages.project.en ?? 0],
                [t.arabic, r.languages.abstract.ar ?? 0, r.languages.project.ar ?? 0],
              ]}
            />
            <p className="mt-3 text-xs text-muted">
              {t.total}: {lang("en") + lang("ar")}
            </p>
          </Card>
          <Card id="team-sizes" title={t.teamSizes}>
            {r.team_sizes.length === 0 ? (
              <p className="text-sm text-muted">{t.empty}</p>
            ) : (
              <Table caption={t.teamSizes} head={[t.members, t.teams]} rows={r.team_sizes.map((x) => [x.size, x.teams])} />
            )}
          </Card>
          <Card id="recommendations" title={t.recommendations}>
            <Table
              caption={t.recommendations}
              head={[dict.admin.detail.recommendation, t.count]}
              rows={RECOMMENDATIONS.map((k) => [dict.admin.detail.recommendations[k], r.recommendations[k] ?? 0])}
            />
          </Card>
        </div>

        <Card id="reviewers" title={t.reviewers}>
          {r.reviewers.length === 0 ? (
            <p className="text-sm text-muted">{t.empty}</p>
          ) : (
            <Table caption={t.reviewers} head={[t.reviewer, t.assigned, t.reviewed]} rows={r.reviewers.map((x) => [x.name, x.assigned, x.reviewed])} />
          )}
        </Card>
      </div>
    </>
  );
}
