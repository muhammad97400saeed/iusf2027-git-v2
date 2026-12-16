import Link from "next/link";
import { CalendarClock, UserRound } from "lucide-react";
import { SubmissionForm } from "./SubmissionForm";
import { RichText } from "@/components/ui/RichText";
import { format, pick, type Locale } from "@/lib/i18n/config";
import { getDictionary } from "@/lib/i18n";
import { getContent, getFaculties, getSettings, getThemes } from "@/lib/data/public";
import { toFormSettings } from "@/lib/data/types";
import { contentText } from "@/lib/content";
import { formatDeadline, isPast } from "@/lib/format";
import { createSessionClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/env";

/** Server wrapper shared by the abstract and project submission pages. */
export async function FormPage({
  kind,
  locale,
  facultySlug,
}: {
  kind: "abstract" | "project";
  locale: Locale;
  facultySlug?: string;
}) {
  const t = getDictionary(locale);
  const [settings, allFaculties, allThemes, content] = await Promise.all([getSettings(), getFaculties(), getThemes(), getContent()]);
  // Every submission needs a theme of its faculties, so the form offers only faculties that have some.
  const themes = allThemes.flatMap((th) => (th.faculty_id ? [{ id: th.id, faculty_id: th.faculty_id, title: pick(th, "title", locale) }] : []));
  const faculties = allFaculties.filter((f) => themes.some((th) => th.faculty_id === f.id));
  const deadline = kind === "abstract" ? settings.abstract_deadline : settings.project_deadline ?? settings.abstract_deadline;
  const closed = !settings.submissions_open || isPast(deadline);
  const preselect = facultySlug ? faculties.find((f) => f.slug === facultySlug)?.id ?? null : null;
  const title = kind === "abstract" ? t.forms.abstractTitle : t.forms.projectTitle;
  const other = kind === "abstract" ? "project" : "abstract";

  // Optional student accounts (off unless a Super Admin turned them on).
  let accountEmail: string | null = null;
  if (settings.require_student_accounts && isSupabaseConfigured()) {
    const { data } = await (await createSessionClient()).auth.getUser();
    accountEmail = data.user?.email ?? null;
  }
  const needsSignIn = settings.require_student_accounts && !accountEmail;

  return (
    <div className="bg-brand-50/60 pb-8">
      <div className="border-b border-line bg-white">
        <div className="container-page flex flex-col gap-4 py-10 md:flex-row md:items-end md:justify-between md:py-12">
          <div>
            <h1 className="text-3xl font-semibold text-brand-900 md:text-4xl">{title}</h1>
            {deadline && (
              <p className="mt-3 inline-flex items-center gap-2 text-md font-medium text-accent-700">
                <CalendarClock className="size-5" aria-hidden="true" />
                {format(t.forms.deadlineNote, { date: formatDeadline(deadline, locale, true) })}
              </p>
            )}
          </div>
          <Link href={`/${locale}/submit/${other}`} className="text-sm font-medium text-brand-700 underline underline-offset-4">
            {kind === "abstract" ? t.home.ctaProject : t.home.ctaAbstract}
          </Link>
        </div>
      </div>
      <div className="container-page max-w-4xl py-10">
        {closed ? (
          <div className="card p-8" role="status">
            <h2 className="text-xl font-semibold text-brand-900">{t.forms.closedTitle}</h2>
            <RichText text={contentText(content, "submissions.closed_message", locale, settings)} className="prose-body mt-3 text-muted" />
          </div>
        ) : needsSignIn ? (
          <div className="card p-8" role="status">
            <h2 className="flex items-center gap-2 text-xl font-semibold text-brand-900">
              <UserRound className="size-5 text-brand-700" aria-hidden="true" />
              {t.account.requiredTitle}
            </h2>
            <p className="mt-3 max-w-[60ch] text-muted">{t.account.requiredText}</p>
            <Link href={`/${locale}/account/sign-in?next=${encodeURIComponent(`/${locale}/submit/${kind}`)}`} className="btn btn-accent mt-6">
              {t.account.requiredCta}
            </Link>
          </div>
        ) : (
          <SubmissionForm
            accountEmail={accountEmail}
            kind={kind}
            locale={locale}
            settings={toFormSettings(settings)}
            faculties={faculties.map((f) => ({
              id: f.id,
              slug: f.slug,
              name: pick(f, "name", locale),
              shortName: pick(f, "short_name", locale) || pick(f, "name", locale),
              icon: f.icon,
            }))}
            themes={themes}
            preselectFacultyId={preselect}
            intro={contentText(content, kind === "abstract" ? "form.abstract_intro" : "form.project_intro", locale, settings)}
            nextSteps={contentText(content, "confirmation.next_steps", locale, settings)}
            t={{ forms: t.forms, errors: t.errors, common: t.common }}
          />
        )}
      </div>
    </div>
  );
}
