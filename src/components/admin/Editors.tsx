"use client";

import { useState } from "react";
import { ChevronDown, Plus, TriangleAlert, Trash2 } from "lucide-react";
import { ActionForm, SubmitButton } from "./ActionForm";
import { Checkbox, Input, Select, Textarea } from "./Fields";
import { FacultyIcon } from "@/components/ui/FacultyIcon";
import {
  createFaculty,
  deleteCommitteeMember,
  deleteFaculty,
  deleteTheme,
  removeFacultyImage,
  saveCommitteeMember,
  saveContentBlock,
  saveFaculty,
  saveSettings,
  saveTheme,
  uploadFacultyImage,
  uploadLogo,
} from "@/actions/admin/content";
import { FACULTY_ICONS, type CommitteeMember, type ContentBlock, type Faculty, type SiteSettings, type Theme } from "@/lib/data/types";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { format } from "@/lib/i18n/config";

type AdminT = Dictionary["admin"];

/** Two columns: English (LTR) and Arabic (RTL) versions of a field. */
function Pair({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-4 md:grid-cols-2">{children}</div>;
}

// ---------------------------------------------------------------- faculty
export function FacultyForm({ locale, faculty, t, canDelete }: { locale: string; faculty: Faculty | null; t: AdminT; canDelete: boolean }) {
  const f = t.faculties.fields;
  const [icon, setIcon] = useState<string>(faculty?.icon ?? "book");
  return (
    <>
      <ActionForm
        action={faculty ? saveFaculty : createFaculty}
        locale={locale}
        hidden={faculty ? { id: faculty.id } : undefined}
        className="card space-y-5 p-6"
      >
        {(state) => (
          <>
            <Pair>
              <Input name="name_en" label={f.nameEn} defaultValue={faculty?.name_en} required state={state} dir="ltr" />
              <Input name="name_ar" label={f.nameAr} defaultValue={faculty?.name_ar} required state={state} dir="rtl" />
              <Input name="short_name_en" label={f.shortEn} defaultValue={faculty?.short_name_en ?? ""} state={state} dir="ltr" />
              <Input name="short_name_ar" label={f.shortAr} defaultValue={faculty?.short_name_ar ?? ""} state={state} dir="rtl" />
            </Pair>
            <div className="grid gap-4 md:grid-cols-[2fr_1fr_1fr]">
              <Input name="slug" label={f.slug} hint={f.slugHint} defaultValue={faculty?.slug} required state={state} dir="ltr" pattern="[a-z0-9]+(-[a-z0-9]+)*" />
              <div>
                <Select
                  name="icon"
                  label={f.icon}
                  value={icon}
                  onChange={(e) => setIcon(e.target.value)}
                  options={FACULTY_ICONS.map((i) => ({ value: i, label: i }))}
                />
                <span className="mt-2 inline-flex size-10 items-center justify-center rounded-md bg-brand-900 text-white" aria-hidden="true">
                  <FacultyIcon name={icon} className="size-5" />
                </span>
              </div>
              <Input name="sort_order" label={f.sortOrder} type="number" defaultValue={faculty?.sort_order ?? 0} state={state} />
            </div>
            <Pair>
              <Textarea name="intro_en" label={f.introEn} defaultValue={faculty?.intro_en} rows={3} state={state} dir="ltr" />
              <Textarea name="intro_ar" label={f.introAr} defaultValue={faculty?.intro_ar} rows={3} state={state} dir="rtl" />
              <Textarea name="description_en" label={f.descriptionEn} defaultValue={faculty?.description_en} rows={6} state={state} dir="ltr" />
              <Textarea name="description_ar" label={f.descriptionAr} defaultValue={faculty?.description_ar} rows={6} state={state} dir="rtl" />
              <Textarea name="participation_en" label={f.participationEn} defaultValue={faculty?.participation_en} rows={5} state={state} dir="ltr" />
              <Textarea name="participation_ar" label={f.participationAr} defaultValue={faculty?.participation_ar} rows={5} state={state} dir="rtl" />
              <Input name="dean_name_en" label={f.deanEn} defaultValue={faculty?.dean_name_en ?? ""} state={state} dir="ltr" />
              <Input name="dean_name_ar" label={f.deanAr} defaultValue={faculty?.dean_name_ar ?? ""} state={state} dir="rtl" />
            </Pair>
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-5">
              <Checkbox name="is_published" label={f.published} defaultChecked={faculty?.is_published ?? true} />
              <SubmitButton>{faculty ? t.faculties.save : t.faculties.create}</SubmitButton>
            </div>
          </>
        )}
      </ActionForm>
      {faculty && canDelete && (
        <ActionForm action={deleteFaculty} locale={locale} hidden={{ id: faculty.id }} confirm={t.faculties.deleteConfirm} className="mt-4">
          <SubmitButton className="btn btn-danger btn-sm">{t.faculties.deleteFaculty}</SubmitButton>
        </ActionForm>
      )}
    </>
  );
}

export function ImageField({
  locale,
  facultyId,
  column,
  label,
  url,
  t,
}: {
  locale: string;
  facultyId: string;
  column: "banner_url" | "card_image_url";
  label: string;
  url: string | null;
  t: AdminT;
}) {
  return (
    <div className="space-y-3">
      <p className="field-label text-sm">{label}</p>
      {url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="aspect-[3/1] w-full rounded-md border border-line object-cover" />
      )}
      <ActionForm action={uploadFacultyImage} locale={locale} hidden={{ id: facultyId, column }} resetOnSuccess className="space-y-2">
        <input type="file" name="file" aria-label={label} accept="image/png,image/jpeg,image/webp" required className="block w-full text-sm file:me-3 file:rounded-md file:border-0 file:bg-brand-100 file:px-3 file:py-2 file:text-brand-800" />
        <span className="field-hint">{t.faculties.fields.imageHint}</span>
        <SubmitButton className="btn btn-secondary btn-sm">{t.faculties.fields.upload}</SubmitButton>
      </ActionForm>
      {url && (
        <ActionForm action={removeFacultyImage} locale={locale} hidden={{ id: facultyId, column }} messagePosition="none">
          <SubmitButton className="btn btn-quiet btn-sm">{t.faculties.fields.removeImage}</SubmitButton>
        </ActionForm>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- themes
function ThemeFields({ theme, t, state }: { theme?: Theme; t: AdminT; state: Parameters<typeof Input>[0]["state"] }) {
  const f = t.faculties.themes;
  return (
    <div className="space-y-4">
      <Pair>
        <Textarea name="title_en" label={f.titleEn} defaultValue={theme?.title_en} rows={2} required state={state} dir="ltr" id={theme?.id} />
        <Textarea name="title_ar" label={f.titleAr} defaultValue={theme?.title_ar} rows={2} required state={state} dir="rtl" id={theme?.id} />
        <Textarea name="description_en" label={f.descriptionEn} defaultValue={theme?.description_en ?? ""} rows={4} state={state} dir="ltr" id={theme?.id} />
        <Textarea name="description_ar" label={f.descriptionAr} defaultValue={theme?.description_ar ?? ""} rows={4} state={state} dir="rtl" id={theme?.id} />
        <Textarea name="areas_en" label={f.areasEn} defaultValue={theme?.areas_en.join("\n")} rows={3} state={state} dir="ltr" id={theme?.id} />
        <Textarea name="areas_ar" label={f.areasAr} defaultValue={theme?.areas_ar.join("\n")} rows={3} state={state} dir="rtl" id={theme?.id} />
      </Pair>
      <div className="grid items-end gap-4 md:grid-cols-[8rem_1fr_1fr_2fr]">
        <Input name="sort_order" label={f.sortOrder} type="number" defaultValue={theme?.sort_order ?? 0} state={state} id={theme?.id} />
        <Checkbox name="is_published" label={f.published} defaultChecked={theme?.is_published ?? true} />
        <Checkbox name="needs_review" label={f.needsReview} defaultChecked={theme?.needs_review ?? false} />
        <Input name="review_note" label={f.reviewNote} defaultValue={theme?.review_note ?? ""} state={state} id={theme?.id} />
      </div>
      {theme?.source_ref && (
        <p className="text-xs text-muted">
          {f.source}: <span className="ltr-isolate">{theme.source_ref}</span>
        </p>
      )}
    </div>
  );
}

export function ThemeEditor({ locale, facultyId, themes, t }: { locale: string; facultyId: string | null; themes: Theme[]; t: AdminT }) {
  const f = t.faculties.themes;
  const title = (th: Theme) => (locale === "ar" ? th.title_ar : th.title_en);
  return (
    <div className="space-y-3">
      {themes.length === 0 && <p className="card p-6 text-sm text-muted">{f.empty}</p>}
      {themes.map((th, i) => (
        <details key={th.id} className="card group overflow-hidden" open={th.needs_review && i < 0}>
          <summary className="flex cursor-pointer list-none items-start justify-between gap-4 p-4 hover:bg-brand-50/60">
            <span className="min-w-0">
              <span className="block text-xs text-muted">#{i + 1}</span>
              <span className="block font-medium text-brand-900">{title(th)}</span>
              <span className="mt-1 flex flex-wrap gap-2">
                {!th.is_published && <span className="badge bg-brand-100 text-muted">{t.faculties.unpublished}</span>}
                {th.needs_review && (
                  <span className="badge bg-accent-100 text-accent-700">
                    <TriangleAlert className="size-3" aria-hidden="true" />
                    {f.flagged}
                  </span>
                )}
              </span>
              {th.needs_review && th.review_note && <span className="mt-1 block text-xs text-accent-700">{th.review_note}</span>}
            </span>
            <ChevronDown className="mt-1 size-5 shrink-0 text-muted transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="border-t border-line p-4">
            <ActionForm action={saveTheme} locale={locale} hidden={{ id: th.id }}>
              {(state) => (
                <>
                  <ThemeFields theme={th} t={t} state={state} />
                  <div className="mt-4 flex justify-end">
                    <SubmitButton>{f.save}</SubmitButton>
                  </div>
                </>
              )}
            </ActionForm>
            <ActionForm action={deleteTheme} locale={locale} hidden={{ id: th.id }} confirm={f.deleteConfirm} className="mt-3">
              <SubmitButton className="btn btn-quiet btn-sm !text-danger-700">
                <Trash2 className="size-4" aria-hidden="true" />
                {f.delete}
              </SubmitButton>
            </ActionForm>
          </div>
        </details>
      ))}

      <details className="card group overflow-hidden">
        <summary className="flex cursor-pointer list-none items-center gap-2 p-4 font-medium text-brand-700 hover:bg-brand-50/60">
          <Plus className="size-4" aria-hidden="true" />
          {f.add}
        </summary>
        <div className="border-t border-line p-4">
          <ActionForm action={saveTheme} locale={locale} hidden={{ faculty_id: facultyId ?? "" }} resetOnSuccess>
            {(state) => (
              <>
                <ThemeFields t={t} state={state} />
                <div className="mt-4 flex justify-end">
                  <SubmitButton>{f.create}</SubmitButton>
                </div>
              </>
            )}
          </ActionForm>
        </div>
      </details>
    </div>
  );
}

// ---------------------------------------------------------------- content blocks
export function ContentBlockForm({ locale, block, t, tokens }: { locale: string; block: ContentBlock; t: AdminT; tokens: string }) {
  return (
    <ActionForm action={saveContentBlock} locale={locale} hidden={{ key: block.key }} className="card space-y-4 p-5">
      <div>
        <h3 className="font-medium text-brand-900">{block.label}</h3>
        {block.help_text && <p className="mt-1 text-xs text-muted">{block.help_text}</p>}
        <p className="mt-1 text-xs text-muted">{format(t.content.tokens, { tokens })}</p>
      </div>
      <Pair>
        <Textarea name="value_en" label={t.content.english} defaultValue={block.value_en} rows={block.multiline ? 6 : 2} dir="ltr" id={block.key} />
        <Textarea name="value_ar" label={t.content.arabic} defaultValue={block.value_ar} rows={block.multiline ? 6 : 2} dir="rtl" id={block.key} />
      </Pair>
      <div className="flex justify-end">
        <SubmitButton className="btn btn-primary btn-sm">{t.content.save}</SubmitButton>
      </div>
    </ActionForm>
  );
}

// ---------------------------------------------------------------- committee
function CommitteeFields({ m, t }: { m?: CommitteeMember; t: AdminT }) {
  const c = t.committee;
  return (
    <>
      <div className="grid gap-4 md:grid-cols-[1fr_8rem]">
        <Select
          name="group_key"
          label={c.group}
          defaultValue={m?.group_key ?? "committee"}
          options={[
            { value: "patron", label: c.patron },
            { value: "committee", label: c.committee },
          ]}
          id={m?.id}
        />
        <Input name="sort_order" label={c.sortOrder} type="number" defaultValue={m?.sort_order ?? 0} id={m?.id} />
      </div>
      <Pair>
        <Input name="name_en" label={c.nameEn} defaultValue={m?.name_en} required dir="ltr" id={m?.id} />
        <Input name="name_ar" label={c.nameAr} defaultValue={m?.name_ar} required dir="rtl" id={m?.id} />
        <Input name="role_en" label={c.roleEn} defaultValue={m?.role_en} dir="ltr" id={m?.id} />
        <Input name="role_ar" label={c.roleAr} defaultValue={m?.role_ar} dir="rtl" id={m?.id} />
      </Pair>
      <Checkbox name="is_published" label={c.published} defaultChecked={m?.is_published ?? true} />
    </>
  );
}

export function CommitteeEditor({ locale, members, t }: { locale: string; members: CommitteeMember[]; t: AdminT }) {
  const c = t.committee;
  return (
    <div className="space-y-4">
      {members.map((m) => (
        <div key={m.id} className="card p-5">
          <ActionForm action={saveCommitteeMember} locale={locale} hidden={{ id: m.id }} className="space-y-4">
            <CommitteeFields m={m} t={t} />
            <div className="flex justify-end">
              <SubmitButton className="btn btn-primary btn-sm">{c.save}</SubmitButton>
            </div>
          </ActionForm>
          <ActionForm action={deleteCommitteeMember} locale={locale} hidden={{ id: m.id }} confirm={c.deleteConfirm} messagePosition="none">
            <SubmitButton className="btn btn-quiet btn-sm !text-danger-700">{c.delete}</SubmitButton>
          </ActionForm>
        </div>
      ))}
      <details className="card overflow-hidden">
        <summary className="flex cursor-pointer list-none items-center gap-2 p-4 font-medium text-brand-700 hover:bg-brand-50/60">
          <Plus className="size-4" aria-hidden="true" />
          {c.add}
        </summary>
        <div className="border-t border-line p-5">
          <ActionForm action={saveCommitteeMember} locale={locale} resetOnSuccess className="space-y-4">
            <CommitteeFields t={t} />
            <div className="flex justify-end">
              <SubmitButton className="btn btn-primary btn-sm">{c.add}</SubmitButton>
            </div>
          </ActionForm>
        </div>
      </details>
    </div>
  );
}

// ---------------------------------------------------------------- settings
export function SettingsForm({
  locale,
  settings,
  deadlines,
  t,
  canStudentSettings,
}: {
  locale: string;
  settings: SiteSettings;
  deadlines: { abstract: string; project: string };
  t: AdminT;
  /** Only Super Admins may switch student accounts on or off. */
  canStudentSettings: boolean;
}) {
  const f = t.settings.fields;
  const s = t.settings.sections;
  const [social, setSocial] = useState(settings.social_links.length ? settings.social_links : [{ platform: "", url: "" }]);
  const section = "card space-y-4 p-6";
  const h = "text-lg font-semibold text-brand-900";
  return (
    <ActionForm action={saveSettings} locale={locale} className="space-y-6" messagePosition="top">
      {(state) => (
        <>
          <section className={section}>
            <h2 className={h}>{s.conference}</h2>
            <div className="grid gap-4 md:grid-cols-3">
              <Input name="short_name" label={f.shortName} defaultValue={settings.short_name} state={state} dir="ltr" />
              <Input name="academic_year" label={f.academicYear} defaultValue={settings.academic_year ?? ""} state={state} dir="ltr" />
              <Input name="university_url" label={f.universityUrl} type="url" defaultValue={settings.university_url ?? ""} state={state} dir="ltr" />
            </div>
            <Pair>
              <Input name="conference_name_en" label={f.nameEn} defaultValue={settings.conference_name_en} required state={state} dir="ltr" />
              <Input name="conference_name_ar" label={f.nameAr} defaultValue={settings.conference_name_ar} required state={state} dir="rtl" />
              <Input name="tagline_en" label={f.taglineEn} defaultValue={settings.tagline_en} state={state} dir="ltr" />
              <Input name="tagline_ar" label={f.taglineAr} defaultValue={settings.tagline_ar} state={state} dir="rtl" />
              <Input name="university_name_en" label={f.universityEn} defaultValue={settings.university_name_en} state={state} dir="ltr" />
              <Input name="university_name_ar" label={f.universityAr} defaultValue={settings.university_name_ar} state={state} dir="rtl" />
              <Input name="venue_en" label={f.venueEn} defaultValue={settings.venue_en ?? ""} state={state} dir="ltr" />
              <Input name="venue_ar" label={f.venueAr} defaultValue={settings.venue_ar ?? ""} state={state} dir="rtl" />
            </Pair>
          </section>

          <section className={section}>
            <h2 className={h}>{s.dates}</h2>
            <div className="grid gap-4 md:grid-cols-2">
              <Input name="start_date" label={f.startDate} type="date" defaultValue={settings.start_date ?? ""} state={state} />
              <Input name="end_date" label={f.endDate} type="date" defaultValue={settings.end_date ?? ""} state={state} />
              <Input name="abstract_deadline" label={f.abstractDeadline} type="datetime-local" defaultValue={deadlines.abstract} state={state} />
              <Input name="project_deadline" label={f.projectDeadline} hint={f.projectDeadlineHint} type="datetime-local" defaultValue={deadlines.project} state={state} />
            </div>
          </section>

          <section className={section}>
            <h2 className={h}>{s.submissions}</h2>
            <Checkbox name="submissions_open" label={f.submissionsOpen} defaultChecked={settings.submissions_open} />
            <div className="grid gap-4 md:grid-cols-4">
              <Input name="abstract_word_limit" label={f.abstractWordLimit} type="number" min={50} max={3000} defaultValue={settings.abstract_word_limit} state={state} />
              <Input name="project_word_limit" label={f.projectWordLimit} type="number" min={50} max={3000} defaultValue={settings.project_word_limit} state={state} />
              <Input name="min_team_members" label={f.minTeam} type="number" min={1} max={50} defaultValue={settings.min_team_members} state={state} />
              <Input name="max_team_members" label={f.maxTeam} hint={f.maxTeamHint} type="number" min={1} max={50} defaultValue={settings.max_team_members ?? ""} state={state} />
            </div>
            <div className="flex flex-wrap gap-6">
              <Checkbox name="require_video_url" label={f.requireVideo} defaultChecked={settings.require_video_url} />
              <Checkbox name="require_github_url" label={f.requireGithub} defaultChecked={settings.require_github_url} />
            </div>
          </section>

          <section className={section}>
            <h2 className={h}>{s.access}</h2>
            <div>
              <Checkbox name="tracking_enabled" label={f.trackingEnabled} defaultChecked={settings.tracking_enabled} />
              <p className="field-hint">{f.trackingEnabledHint}</p>
            </div>
            <fieldset className="space-y-4 rounded-md border border-line p-4" disabled={!canStudentSettings}>
              <legend className="px-1 text-sm text-muted">{f.superOnly}</legend>
              {canStudentSettings && <input type="hidden" name="student_settings" value="1" />}
              <div>
                <Checkbox name="require_student_accounts" label={f.requireStudentAccounts} defaultChecked={settings.require_student_accounts} />
                <p className="field-hint">{f.requireStudentAccountsHint}</p>
              </div>
              <Input
                name="student_email_domain"
                label={f.studentEmailDomain}
                hint={f.studentEmailDomainHint}
                defaultValue={settings.student_email_domain ?? ""}
                placeholder="iu.edu.eg"
                state={state}
                dir="ltr"
                className="max-w-sm"
              />
            </fieldset>
          </section>

          <section className={section}>
            <h2 className={h}>{s.contact}</h2>
            <div className="grid gap-4 md:grid-cols-2">
              <Input name="contact_email" label={f.contactEmail} type="email" defaultValue={settings.contact_email ?? ""} state={state} dir="ltr" />
              <Input name="contact_phone" label={f.contactPhone} defaultValue={settings.contact_phone ?? ""} state={state} dir="ltr" />
              <Input name="address_en" label={f.addressEn} defaultValue={settings.address_en ?? ""} state={state} dir="ltr" />
              <Input name="address_ar" label={f.addressAr} defaultValue={settings.address_ar ?? ""} state={state} dir="rtl" />
            </div>
          </section>

          <section className={section}>
            <h2 className={h}>{s.social}</h2>
            {social.map((row, i) => (
              <div key={i} className="grid items-end gap-3 md:grid-cols-[12rem_1fr_auto]">
                <Input name="social_platform" label={f.socialPlatform} defaultValue={row.platform} id={String(i)} placeholder="Facebook" />
                <Input name="social_url" label={f.socialUrl} type="url" defaultValue={row.url} id={String(i)} dir="ltr" placeholder="https://" />
                <button
                  type="button"
                  className="btn btn-quiet"
                  onClick={() => setSocial((list) => list.filter((_, j) => j !== i))}
                  aria-label={t.users.remove}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              </div>
            ))}
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSocial((l) => [...l, { platform: "", url: "" }])}>
              <Plus className="size-4" aria-hidden="true" />
              {f.socialAdd}
            </button>
          </section>

          <div className="sticky bottom-4 flex justify-end">
            <SubmitButton className="btn btn-primary shadow-lg">{t.settings.save}</SubmitButton>
          </div>
        </>
      )}
    </ActionForm>
  );
}

export function LogoField({ locale, column, label, url, t }: { locale: string; column: "logo_url" | "logo_light_url"; label: string; url: string | null; t: AdminT }) {
  return (
    <div className="space-y-3">
      <p className="field-label text-sm">{label}</p>
      <div className={`flex h-20 items-center justify-center rounded-md border border-line ${column === "logo_light_url" ? "bg-brand-950" : "bg-white"}`}>
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt="" className="max-h-14 max-w-[80%] object-contain" />
        ) : (
          <span className={`text-sm ${column === "logo_light_url" ? "text-brand-200" : "text-muted"}`}>—</span>
        )}
      </div>
      <ActionForm action={uploadLogo} locale={locale} hidden={{ column }} resetOnSuccess className="space-y-2">
        <input type="file" name="file" aria-label={label} accept="image/png,image/jpeg,image/webp" required className="block w-full text-sm file:me-3 file:rounded-md file:border-0 file:bg-brand-100 file:px-3 file:py-2 file:text-brand-800" />
        <SubmitButton className="btn btn-secondary btn-sm">{t.faculties.fields.upload}</SubmitButton>
      </ActionForm>
      {url && (
        <ActionForm action={uploadLogo} locale={locale} hidden={{ column, remove: "1" }} messagePosition="none">
          <SubmitButton className="btn btn-quiet btn-sm">{t.faculties.fields.removeImage}</SubmitButton>
        </ActionForm>
      )}
    </div>
  );
}
