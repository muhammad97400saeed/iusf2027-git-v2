import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, ClipboardCheck, Crown, ExternalLink, EyeOff, MessageCircle } from "lucide-react";
import { format, pick, type Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";
import { requireAdminPage } from "@/lib/auth/admin";
import { canViewSubmission } from "@/lib/auth/faculty-access";
import { getReviewerOptions, getSubmission, type SubmissionType } from "@/lib/data/admin";
import { formatDateTime } from "@/lib/format";
import { whatsappLink } from "@/lib/validation/text";
import { StatusBadge } from "./StatusBadge";
import { AssignmentsPanel, DeleteSubmissionButton, EvaluationForm, NotesForm, StatusForm, TeamMessageForm } from "./ReviewForms";
import { Forbidden } from "./AdminShell";
import { deleteSubmission } from "@/actions/admin/submissions";

export async function SubmissionDetailView({ type, id, locale }: { type: SubmissionType; id: string; locale: Locale }) {
  const t = getDictionary(locale);
  const d = t.admin.detail;
  const { db, allowed, has, admin } = await requireAdminPage(locale, ["submissions.view_all", "submissions.review"]);
  if (!allowed) return <Forbidden message={t.admin.errors.forbidden} />;
  const [s, reviewerOptions] = await Promise.all([
    getSubmission(db, type, id),
    has("submissions.assign") ? getReviewerOptions(db) : [],
  ]);
  if (!s) notFound();
  // Only reviewers who may see this submission can be assigned.
  const facultyIds = s.faculties.map((f) => f.id);
  const reviewers = reviewerOptions.filter((r) =>
    canViewSubmission({ role: r.role, assignedFacultyId: r.assigned_faculty_id, allowedFacultyIds: r.faculty_ids }, type, facultyIds),
  );
  const mine = s.reviews.find((r) => r.reviewer_id === admin?.user_id) ?? null;
  const canEvaluate = has("submissions.review") && s.assigned_to_me;
  const others = s.reviews.filter((r) => r.reviewer_id !== admin?.user_id);
  const showEvaluations = others.length > 0 || has("submissions.view_all");
  const back = `/${locale}/admin/${type === "project" ? "projects" : "abstracts"}`;
  const Back = locale === "ar" ? ArrowRight : ArrowLeft;
  const link = (href: string) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 break-all text-brand-700 underline underline-offset-4 ltr-isolate">
      {href}
      <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
    </a>
  );

  return (
    <>
      <Link href={back} className="mb-4 inline-flex items-center gap-2 text-sm text-brand-700 hover:underline">
        <Back className="size-4" aria-hidden="true" />
        {type === "project" ? d.backProjects : d.backAbstracts}
      </Link>
      <div className="mb-8 flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div>
          <p className="text-sm text-muted ltr-isolate">{s.reference_code}</p>
          <h1 className="mt-1 text-2xl font-semibold text-brand-900 md:text-3xl" dir="auto">{s.title ?? s.team.group_name}</h1>
          <p className="mt-2 text-sm text-muted">
            {d.submittedAt}: {formatDateTime(s.submitted_at, locale)} — {d.language}: {s.locale === "ar" ? "العربية" : "English"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {s.assigned_to_me && (
            <span className="badge bg-brand-100 text-brand-800">
              <ClipboardCheck className="size-3.5" aria-hidden="true" />
              {d.assignedToYou}
            </span>
          )}
          <StatusBadge status={s.status} label={t.statuses[s.status]} />
        </div>
      </div>
      {s.contact_masked && (
        <p className="mb-6 flex items-center gap-2 text-sm text-muted">
          <EyeOff className="size-4" aria-hidden="true" />
          {d.maskedNote}
        </p>
      )}

      <div className="grid gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <section className="card p-6">
            <dl className="grid gap-x-6 gap-y-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted">{s.faculties.length > 1 ? d.faculties : d.faculty}</dt>
                <dd className="mt-1 font-medium">
                  <ul>{s.faculties.map((f) => <li key={f.id}>{pick(f, "name", locale)}</li>)}</ul>
                </dd>
              </div>
              <div>
                <dt className="text-muted">{d.themes}</dt>
                <dd className="mt-1 font-medium">
                  <ul className="space-y-2">
                    {s.themes.map((th) => (
                      <li key={th.id}>
                        {pick(th, "title", locale)}
                        {(th.is_conference || s.faculties.length > 1) && (
                          <span className="block text-xs font-normal text-muted">{th.is_conference ? d.conferenceTheme : pick(th, "faculty", locale)}</span>
                        )}
                      </li>
                    ))}
                  </ul>
                </dd>
              </div>
              {type === "project" && (
                <>
                  <div>
                    <dt className="text-muted">{d.video}</dt>
                    <dd className="mt-1">{s.video_url ? link(s.video_url) : <span className="text-muted">{d.notProvided}</span>}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">{d.github}</dt>
                    <dd className="mt-1">{s.github_url ? link(s.github_url) : <span className="text-muted">{d.notProvided}</span>}</dd>
                  </div>
                </>
              )}
            </dl>
          </section>

          <section className="card p-6" aria-labelledby="text-title">
            <div className="mb-3 flex items-center justify-between">
              <h2 id="text-title" className="text-lg font-semibold text-brand-900">{type === "project" ? d.description : d.abstract}</h2>
              <span className="text-sm text-muted">{format(d.words, { n: s.word_count })}</span>
            </div>
            <p className="whitespace-pre-wrap leading-relaxed" dir="auto">{s.text}</p>
          </section>

          <section className="card p-6" aria-labelledby="team-title">
            <h2 id="team-title" className="mb-4 text-lg font-semibold text-brand-900">{d.team}</h2>
            <dl className="mb-5 grid gap-4 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-muted">{d.group}</dt>
                <dd className="mt-1 font-medium" dir="auto">{s.team.group_name}</dd>
              </div>
              <div>
                <dt className="text-muted">{d.supervisor}</dt>
                <dd className="mt-1 font-medium" dir="auto">{s.team.supervisor_name}</dd>
              </div>
              <div>
                <dt className="text-muted">{d.whatsapp}</dt>
                <dd className="mt-1">
                  {s.contact_masked ? (
                    <span className="font-medium ltr-isolate">{s.team.whatsapp}</span>
                  ) : (
                    <a href={whatsappLink(s.team.whatsapp)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-medium text-verdigris-700 hover:underline">
                      <MessageCircle className="size-4" aria-hidden="true" />
                      <span className="ltr-isolate">{s.team.whatsapp}</span>
                    </a>
                  )}
                </dd>
              </div>
            </dl>
            <h3 className="mb-2 text-sm font-medium text-muted">{d.members} ({s.members.length})</h3>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line text-muted">
                  <th className="py-2 text-start font-medium">#</th>
                  <th className="py-2 text-start font-medium">{d.studentId}</th>
                  <th className="py-2 text-start font-medium">{d.fullName}</th>
                  <th className="py-2 text-start font-medium"><span className="sr-only">{d.leader}</span></th>
                </tr>
              </thead>
              <tbody>
                {s.members.map((m, i) => (
                  <tr key={`${m.student_id}-${i}`} className={`border-b border-line last:border-0 ${m.is_leader ? "bg-verdigris-100/50" : ""}`}>
                    <td className="py-2.5 tabular-nums text-muted">{i + 1}</td>
                    <td className="py-2.5 font-medium ltr-isolate">{m.student_id}</td>
                    <td className="py-2.5" dir="auto">{m.full_name}</td>
                    <td className="py-2.5">
                      {m.is_leader && (
                        <span className="badge bg-verdigris-100 text-verdigris-700">
                          <Crown className="size-3.5" aria-hidden="true" />
                          {d.leader}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>

        <aside className="space-y-6">
          {canEvaluate && (
            <section className="card border-brand-200 p-6" aria-labelledby="evaluation-title">
              <h2 id="evaluation-title" className="mb-4 text-lg font-semibold text-brand-900">{d.myEvaluation}</h2>
              <EvaluationForm type={type} id={s.id} current={mine} locale={locale} t={d} />
            </section>
          )}

          {(has("submissions.decide") || has("submissions.notes")) && (
            <section className="card p-6" aria-labelledby="review-title">
              <h2 id="review-title" className="mb-4 text-lg font-semibold text-brand-900">{d.decision}</h2>
              {has("submissions.decide") && (
                <>
                  <StatusForm type={type} id={s.id} current={s.status} locale={locale} t={d} statuses={t.statuses} />
                  <hr className="my-6 border-line" />
                  <TeamMessageForm type={type} id={s.id} message={s.team_message ?? ""} locale={locale} t={d} />
                </>
              )}
              {has("submissions.decide") && has("submissions.notes") && <hr className="my-6 border-line" />}
              {has("submissions.notes") && <NotesForm type={type} id={s.id} notes={s.admin_notes ?? ""} locale={locale} t={d} />}
            </section>
          )}
          {!has("submissions.decide") && s.team_message && (
            <section className="card p-6">
              <h2 className="mb-2 text-sm font-semibold text-brand-900">{d.teamMessage}</h2>
              <p className="whitespace-pre-wrap text-sm" dir="auto">{s.team_message}</p>
            </section>
          )}

          {(has("submissions.assign") || (has("submissions.view_all") && s.assignments.length > 0)) && (
            <section className="card p-6" aria-labelledby="reviewers-title">
              <h2 id="reviewers-title" className="mb-4 text-lg font-semibold text-brand-900">{d.reviewers}</h2>
              {has("submissions.assign") ? (
                <AssignmentsPanel
                  type={type}
                  id={s.id}
                  assigned={s.assignments}
                  options={reviewers}
                  locale={locale}
                  t={d}
                  s={t.admin.submissions}
                />
              ) : (
                <ul className="space-y-1 text-sm">{s.assignments.map((a) => <li key={a.reviewer_id}>{a.name}</li>)}</ul>
              )}
            </section>
          )}

          {showEvaluations && (
            <section className="card p-6" aria-labelledby="evaluations-title">
              <h2 id="evaluations-title" className="mb-4 text-lg font-semibold text-brand-900">{d.evaluations}</h2>
              {others.length === 0 ? (
                <p className="text-sm text-muted">{d.noEvaluations}</p>
              ) : (
                <ul className="space-y-4">
                  {others.map((r) => (
                    <li key={r.reviewer_id} className="border-s-2 border-brand-200 ps-3 text-sm">
                      <p className="font-medium">{r.reviewer}</p>
                      <p className="mt-0.5">
                        {d.recommendations[r.recommendation]}
                        {r.score !== null && <span className="text-muted"> — {format(d.scoreShort, { n: r.score })}</span>}
                      </p>
                      {r.comments && <p className="mt-1 whitespace-pre-wrap text-muted" dir="auto">{r.comments}</p>}
                      <p className="mt-1 text-xs text-muted">{formatDateTime(r.updated_at, locale)}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          <section className="card p-6" aria-labelledby="history-title">
            <h2 id="history-title" className="mb-4 text-lg font-semibold text-brand-900">{d.history}</h2>
            <ol className="space-y-4 border-s border-line ps-4">
              {s.history.map((h, i) => (
                <li key={i} className="relative text-sm">
                  <span className="absolute -start-[1.3rem] top-1.5 size-2 rounded-full bg-brand-700" aria-hidden="true" />
                  <div className="flex flex-wrap items-center gap-2">
                    {h.from_status && <StatusBadge status={h.from_status} label={t.statuses[h.from_status]} />}
                    {h.from_status && <span className="text-muted" aria-hidden="true">{locale === "ar" ? "←" : "→"}</span>}
                    <StatusBadge status={h.to_status} label={t.statuses[h.to_status]} />
                  </div>
                  <p className="mt-1 text-xs text-muted">
                    {formatDateTime(h.changed_at, locale)} — {h.changed_by ? format(d.by, { name: h.changed_by }) : d.system}
                  </p>
                  {h.note && <p className="mt-1 rounded bg-brand-50 px-2 py-1" dir="auto">{h.note}</p>}
                </li>
              ))}
            </ol>
          </section>

          {has("submissions.delete") && (
            <section className="card border-danger-700/30 p-6">
              <h2 className="mb-3 text-sm font-semibold text-danger-700">{d.danger}</h2>
              <form action={deleteSubmission}>
                <input type="hidden" name="locale" value={locale} />
                <input type="hidden" name="type" value={type} />
                <input type="hidden" name="id" value={s.id} />
                <DeleteSubmissionButton label={d.delete} confirm={d.deleteConfirm} />
              </form>
            </section>
          )}
        </aside>
      </div>
    </>
  );
}
