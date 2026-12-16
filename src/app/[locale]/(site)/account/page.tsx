import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import type { Metadata } from "next";
import { format, isLocale, pick } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";
import { getSettings } from "@/lib/data/public";
import { dbAsUser } from "@/lib/db";
import { callFunction } from "@/lib/db/functions";
import { createSessionClient } from "@/lib/supabase/server";
import { studentSignOut } from "@/actions/student";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { formatDateTime } from "@/lib/format";
import type { SubmissionStatus, SubmissionTheme } from "@/lib/data/types";

export const metadata: Metadata = { robots: { index: false, follow: false } };

interface MySubmission {
  type: "abstract" | "project";
  reference_code: string;
  status: SubmissionStatus;
  submitted_at: string;
  group_name: string;
  title: string | null;
  team_message: string | null;
  themes: SubmissionTheme[];
}

export default async function StudentAccountPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const settings = await getSettings();
  if (!settings.require_student_accounts) notFound();
  const dict = getDictionary(locale);
  const t = dict.account;
  const supabase = await createSessionClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect(`/${locale}/account/sign-in`);
  const mine = ((await callFunction(dbAsUser(data.user.id), "student_my_submissions")) ?? []) as MySubmission[];

  return (
    <div className="bg-brand-50 pb-16">
      <div className="border-b border-line bg-white">
        <div className="container-page flex flex-wrap items-end justify-between gap-4 py-10">
          <div>
            <h1 className="text-3xl font-semibold text-brand-900">{t.title}</h1>
            <p className="mt-2 text-sm text-muted">
              {format(t.signedInAs, { email: "" })}
              <span className="font-medium text-ink ltr-isolate">{data.user.email}</span>
            </p>
          </div>
          <form action={studentSignOut}>
            <input type="hidden" name="locale" value={locale} />
            <button type="submit" className="btn btn-secondary btn-sm">
              {t.signOut}
            </button>
          </form>
        </div>
      </div>
      <div className="container-page max-w-4xl space-y-4 py-10">
        {mine.length === 0 ? (
          <div className="card p-8 text-center">
            <p className="text-muted">{t.none}</p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Link href={`/${locale}/submit/abstract`} className="btn btn-accent">
                {dict.home.ctaAbstract}
              </Link>
              <Link href={`/${locale}/submit/project`} className="btn btn-secondary">
                {dict.home.ctaProject}
              </Link>
            </div>
          </div>
        ) : (
          mine.map((s) => (
            <article key={s.reference_code} className="card p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-sm text-muted">
                    {s.type === "abstract" ? dict.track.result.abstract : dict.track.result.project} —{" "}
                    <span className="ltr-isolate">{s.reference_code}</span>
                  </p>
                  <h2 className="mt-1 text-lg font-semibold text-brand-900" dir="auto">
                    {s.title ?? s.group_name}
                  </h2>
                  <p className="mt-1 text-sm text-muted">{formatDateTime(s.submitted_at, locale)}</p>
                  <ul className="mt-2 list-inside list-disc text-sm text-muted" aria-label={dict.track.result.themes}>
                    {s.themes.map((th) => (
                      <li key={th.id}>{pick(th, "title", locale)}</li>
                    ))}
                  </ul>
                </div>
                <StatusBadge status={s.status} label={dict.statuses[s.status]} />
              </div>
              <p className="mt-3 text-sm">{dict.track.statusHelp[s.status]}</p>
              {s.team_message && (
                <p className="mt-3 whitespace-pre-wrap rounded-md border-s-4 border-accent-500 bg-accent-100/60 px-4 py-3 text-sm" dir="auto">
                  <strong className="block text-brand-900">{dict.track.result.message}</strong>
                  {s.team_message}
                </p>
              )}
            </article>
          ))
        )}
      </div>
    </div>
  );
}
