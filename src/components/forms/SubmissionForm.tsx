"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { CircleAlert, RotateCcw } from "lucide-react";
import { submitAbstract, submitProject, type SubmitResult } from "@/actions/submit";
import { FacultyIcon } from "@/components/ui/FacultyIcon";
import { format, type Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { TECHNICAL_MAX_MEMBERS, type FormSettings } from "@/lib/data/types";
import { countWords, normalizeGithubUrl, normalizeUrl, whatsappLink } from "@/lib/validation/text";
import {
  validateAbstract,
  validateProject,
  type FieldErrors,
  type MemberInput,
} from "@/lib/validation/schemas";
import { TeamMembers, newMember } from "./TeamMembers";
import { FieldError } from "./FieldError";
import { Confirmation, ExternalUrl, type SummaryRow } from "./Confirmation";

export interface FormFaculty {
  id: string;
  slug: string;
  name: string;
  shortName: string;
  icon: string;
}

export interface FormTheme {
  id: string;
  faculty_id: string | null;
  title: string;
}

type Kind = "abstract" | "project";

interface State {
  idempotency_key: string;
  group_name: string;
  faculty_id: string;
  faculty_ids: string[];
  theme_id: string;
  abstract: string;
  title: string;
  description: string;
  video_url: string;
  github_url: string;
  supervisor_name: string;
  whatsapp: string;
  members: MemberInput[];
}

const DRAFT_VERSION = 1;
const FIELD_ORDER = [
  "form",
  "group_name",
  "faculty_id",
  "faculty_ids",
  "theme_id",
  "title",
  "abstract",
  "description",
  "video_url",
  "github_url",
  "supervisor_name",
  "whatsapp",
  "members",
];

function emptyState(preselect: string | null, kind: Kind): State {
  return {
    idempotency_key: "",
    group_name: "",
    faculty_id: kind === "abstract" && preselect ? preselect : "",
    faculty_ids: kind === "project" && preselect ? [preselect] : [],
    theme_id: "",
    abstract: "",
    title: "",
    description: "",
    video_url: "",
    github_url: "",
    supervisor_name: "",
    whatsapp: "",
    members: [newMember(true)],
  };
}

function hasContent(s: State) {
  return Boolean(
    s.group_name || s.abstract || s.title || s.description || s.supervisor_name || s.whatsapp || s.video_url || s.github_url ||
      s.members.some((m) => m.student_id || m.full_name),
  );
}

function fieldOrder(key: string) {
  const base = key.startsWith("members.") ? "members" : key;
  const i = FIELD_ORDER.indexOf(base);
  const sub = key.startsWith("members.") ? Number(key.split(".")[1]) / 100 + 0.001 : 0;
  return (i === -1 ? 99 : i) + sub;
}

function fieldId(key: string) {
  return `f-${key.replace(/\./g, "-")}`;
}

export function SubmissionForm({
  kind,
  locale,
  settings,
  faculties,
  themes,
  preselectFacultyId,
  intro,
  nextSteps,
  accountEmail = null,
  t,
}: {
  kind: Kind;
  locale: Locale;
  settings: FormSettings;
  faculties: FormFaculty[];
  themes: FormTheme[];
  preselectFacultyId: string | null;
  intro: string;
  nextSteps: string;
  /** Signed-in student (optional student-accounts mode). */
  accountEmail?: string | null;
  t: Pick<Dictionary, "forms" | "errors" | "common">;
}) {
  const draftKey = `iusf2027-draft-${kind}`;
  const [state, setState] = useState<State>(() => emptyState(preselectFacultyId, kind));
  const [serverErrors, setServerErrors] = useState<FieldErrors>({});
  const [attempted, setAttempted] = useState(false);
  const [restored, setRestored] = useState(false);
  const [result, setResult] = useState<Extract<SubmitResult, { ok: true }> | null>(null);
  const [summaryRows, setSummaryRows] = useState<SummaryRow[]>([]);
  const [pending, startTransition] = useTransition();
  const startedAt = useRef<number>(0);
  const honeypot = useRef<HTMLInputElement>(null);
  const inFlight = useRef(false);
  const summaryRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const wordLimit = kind === "abstract" ? settings.abstractWordLimit : settings.projectWordLimit;
  const maxMembers = Math.min(TECHNICAL_MAX_MEMBERS, settings.maxTeamMembers ?? TECHNICAL_MAX_MEMBERS);
  const f = t.forms.fields;
  const ctx = useMemo(
    () => ({ facultyIds: faculties.map((x) => x.id), themes: themes.map((x) => ({ id: x.id, faculty_id: x.faculty_id })) }),
    [faculties, themes],
  );

  // ---- draft persistence (sessionStorage keeps input across language switches & reloads)
  useEffect(() => {
    startedAt.current = Date.now();
    try {
      const raw = sessionStorage.getItem(draftKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.v === DRAFT_VERSION && parsed.state && hasContent(parsed.state)) {
          const draft = parsed.state as State;
          // eslint-disable-next-line react-hooks/set-state-in-effect -- restoring a saved draft from sessionStorage after hydration
          setState((s) => ({
            ...s,
            ...draft,
            faculty_id: draft.faculty_id || s.faculty_id,
            faculty_ids: draft.faculty_ids?.length ? draft.faculty_ids : s.faculty_ids,
            members: draft.members?.length ? draft.members : s.members,
          }));
          setRestored(true);
          return;
        }
      }
    } catch {
      /* storage unavailable or corrupt draft */
    }
    setState((s) => (s.idempotency_key ? s : { ...s, idempotency_key: crypto.randomUUID() }));
  }, [draftKey]);

  const saveDraft = useCallback(() => {
    try {
      if (hasContent(stateRef.current)) sessionStorage.setItem(draftKey, JSON.stringify({ v: DRAFT_VERSION, state: stateRef.current }));
    } catch {
      /* ignore quota / privacy mode */
    }
  }, [draftKey]);

  useEffect(() => {
    if (result) return;
    const id = window.setTimeout(saveDraft, 250);
    return () => window.clearTimeout(id);
  }, [state, result, saveDraft]);

  useEffect(() => {
    window.addEventListener("iusf:save-draft", saveDraft);
    window.addEventListener("pagehide", saveDraft);
    return () => {
      window.removeEventListener("iusf:save-draft", saveDraft);
      window.removeEventListener("pagehide", saveDraft);
    };
  }, [saveDraft]);

  // ---- theme options depend on the selected faculty / faculties
  const selectedFacultyIds = useMemo(
    () => (kind === "abstract" ? (state.faculty_id ? [state.faculty_id] : []) : state.faculty_ids),
    [kind, state.faculty_id, state.faculty_ids],
  );
  const themeGroups = useMemo(() => {
    const groups = selectedFacultyIds
      .map((id) => ({
        label: faculties.find((x) => x.id === id)?.name ?? "",
        options: themes.filter((th) => th.faculty_id === id),
      }))
      .filter((g) => g.options.length > 0);
    return [...groups, { label: f.conferenceThemesGroup, options: themes.filter((th) => th.faculty_id === null) }];
  }, [selectedFacultyIds, faculties, themes, f.conferenceThemesGroup]);

  // A theme that no longer fits the selected faculty/faculties is dropped.
  const themeFits = useCallback(
    (themeId: string, facultyIds: string[]) => {
      const theme = themes.find((th) => th.id === themeId);
      return Boolean(theme && (theme.faculty_id === null || facultyIds.includes(theme.faculty_id)));
    },
    [themes],
  );
  const selectFaculties = (ids: string[]) =>
    update((s) => ({
      ...s,
      ...(kind === "abstract" ? { faculty_id: ids[0] ?? "" } : { faculty_ids: ids }),
      theme_id: s.theme_id && themeFits(s.theme_id, ids) ? s.theme_id : "",
    }));

  // ---- validation
  const validate = useCallback(
    (s: State): FieldErrors => {
      const input = {
        idempotency_key: s.idempotency_key || "00000000-0000-4000-8000-000000000000",
        locale,
        group_name: s.group_name,
        theme_id: s.theme_id,
        supervisor_name: s.supervisor_name,
        whatsapp: s.whatsapp,
        members: s.members,
      };
      const res =
        kind === "abstract"
          ? validateAbstract({ ...input, faculty_id: s.faculty_id, abstract: s.abstract }, settings, ctx)
          : validateProject(
              { ...input, faculty_ids: s.faculty_ids, title: s.title, description: s.description, video_url: s.video_url, github_url: s.github_url },
              settings,
              ctx,
            );
      return res.ok ? {} : res.errors;
    },
    [kind, locale, settings, ctx],
  );

  // Before the first submit only server messages show; afterwards fields re-validate live.
  const errors = useMemo<FieldErrors>(
    () => (attempted ? { ...validate(state), ...serverErrors } : serverErrors),
    [attempted, validate, state, serverErrors],
  );

  function update(fn: (s: State) => State) {
    setServerErrors({});
    setState(fn);
  }
  const set = <K extends keyof State>(key: K, value: State[K]) => update((s) => ({ ...s, [key]: value }));

  const errorText = useCallback(
    (code: string | undefined) => {
      if (!code) return undefined;
      const template = (t.errors as Record<string, string>)[code] ?? t.errors.server_error;
      return format(template, { limit: wordLimit, min: settings.minTeamMembers, max: maxMembers });
    },
    [t.errors, wordLimit, settings.minTeamMembers, maxMembers],
  );

  const sortedErrors = Object.entries(errors).sort(([a], [b]) => fieldOrder(a) - fieldOrder(b));

  const focusSummary = () => requestAnimationFrame(() => summaryRef.current?.focus());

  function buildSummary(s: State): SummaryRow[] {
    const facultyNames = (kind === "abstract" ? [s.faculty_id] : s.faculty_ids)
      .map((id) => faculties.find((x) => x.id === id)?.name)
      .filter(Boolean)
      .join(locale === "ar" ? "، " : ", ");
    const theme = themes.find((th) => th.id === s.theme_id)?.title ?? "";
    const rows: SummaryRow[] = [
      { label: f.groupName, value: s.group_name },
      { label: kind === "abstract" ? f.faculty : f.faculties, value: facultyNames },
      { label: kind === "abstract" ? f.theme : f.themeProject, value: theme },
    ];
    if (kind === "project") {
      rows.push({ label: f.projectTitle, value: s.title });
      if (s.video_url) rows.push({ label: f.videoUrl, value: <ExternalUrl href={normalizeUrl(s.video_url)} /> });
      if (s.github_url) rows.push({ label: f.githubUrl, value: <ExternalUrl href={normalizeGithubUrl(s.github_url)} /> });
    } else {
      rows.push({ label: f.abstract, value: format(f.wordCount, { count: countWords(s.abstract), limit: wordLimit }) });
    }
    rows.push(
      {
        label: t.forms.sections.members,
        value: (
          <ul className="space-y-1">
            {s.members.map((m) => (
              <li key={m.key}>
                <span className="ltr-isolate">{m.student_id}</span> — {m.full_name}
                {m.is_leader && <span className="badge ms-2 bg-verdigris-100 text-verdigris-700">{f.leaderShort}</span>}
              </li>
            ))}
          </ul>
        ),
      },
      { label: f.supervisor, value: s.supervisor_name },
      {
        label: f.whatsapp,
        value: (
          <a href={whatsappLink(s.whatsapp)} target="_blank" rel="noopener noreferrer" className="text-brand-700 underline underline-offset-4 ltr-isolate">
            {s.whatsapp}
          </a>
        ),
      },
    );
    return rows;
  }

  function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (pending || inFlight.current) return;
    setAttempted(true);
    const current = { ...state, idempotency_key: state.idempotency_key || crypto.randomUUID() };
    if (current.idempotency_key !== state.idempotency_key) setState(current);
    const clientErrors = validate(current);
    setServerErrors({});
    if (Object.keys(clientErrors).length) {
      focusSummary();
      return;
    }

    inFlight.current = true;
    startTransition(async () => {
      const meta = { honeypot: honeypot.current?.value ?? "", startedAt: startedAt.current, withAccount: Boolean(accountEmail) };
      const common = {
        idempotency_key: current.idempotency_key,
        locale,
        group_name: current.group_name,
        theme_id: current.theme_id,
        supervisor_name: current.supervisor_name,
        whatsapp: current.whatsapp,
        members: current.members,
      };
      let res: SubmitResult;
      try {
        res =
          kind === "abstract"
            ? await submitAbstract({ ...common, faculty_id: current.faculty_id, abstract: current.abstract }, meta)
            : await submitProject(
                {
                  ...common,
                  faculty_ids: current.faculty_ids,
                  title: current.title,
                  description: current.description,
                  video_url: current.video_url,
                  github_url: current.github_url,
                },
                meta,
              );
      } catch {
        res = { ok: false, errors: { form: "server_error" } };
      }
      inFlight.current = false;
      if (res.ok) {
        setSummaryRows(buildSummary(current));
        setResult(res);
        try {
          sessionStorage.removeItem(draftKey);
        } catch {
          /* ignore */
        }
        requestAnimationFrame(() => {
          const el = document.getElementById("confirmation");
          el?.focus();
          el?.scrollIntoView({ block: "start" });
        });
      } else {
        setServerErrors(res.errors);
        focusSummary();
      }
    });
  }

  function reset() {
    try {
      sessionStorage.removeItem(draftKey);
    } catch {
      /* ignore */
    }
    const fresh = { ...emptyState(null, kind), idempotency_key: crypto.randomUUID() };
    setState(fresh);
    setServerErrors({});
    setAttempted(false);
    setRestored(false);
    setResult(null);
    startedAt.current = Date.now();
    window.scrollTo({ top: 0 });
  }

  if (result) {
    return (
      <Confirmation
        kind={kind}
        reference={result.reference_code}
        trackingKey={result.tracking_key}
        accountEmail={result.account_email}
        duplicate={result.duplicate}
        rows={summaryRows}
        nextSteps={nextSteps}
        t={t.forms.confirmation}
        common={t.common}
        locale={locale}
        onReset={reset}
      />
    );
  }

  const textValue = kind === "abstract" ? state.abstract : state.description;
  const words = countWords(textValue);
  const over = words - wordLimit;
  const textKey = kind === "abstract" ? "abstract" : "description";

  const req = <span className="text-danger-700" aria-hidden="true"> *</span>;
  const describe = (key: string, hint?: boolean) =>
    [errors[key] ? `err-${key}` : null, hint ? `hint-${key}` : null].filter(Boolean).join(" ") || undefined;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-8" aria-busy={pending}>
      {intro && <p className="max-w-[65ch] text-muted">{intro}</p>}

      {restored && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-brand-200 bg-brand-50 px-4 py-3 text-sm" role="status">
          <span>{t.forms.draftRestored}</span>
          <button
            type="button"
            className="inline-flex items-center gap-1.5 font-medium text-brand-700 hover:underline"
            onClick={() => {
              if (window.confirm(t.forms.clearConfirm)) reset();
            }}
          >
            <RotateCcw className="size-4" aria-hidden="true" />
            {t.forms.clearDraft}
          </button>
        </div>
      )}

      <div ref={summaryRef} tabIndex={-1} className="outline-none" aria-live="assertive">
        {sortedErrors.length > 0 && (
          <div className="rounded-lg border-2 border-danger-700 bg-danger-50 p-5" role="alert" data-testid="error-summary">
            <p className="flex items-center gap-2 font-semibold text-danger-700">
              <CircleAlert className="size-5" aria-hidden="true" />
              {sortedErrors.length === 1 ? t.forms.errorSummaryOne : format(t.forms.errorSummary, { n: sortedErrors.length })}
            </p>
            <ul className="mt-3 list-inside list-disc space-y-1 text-sm text-danger-700">
              {sortedErrors.map(([key, code]) => (
                <li key={key}>
                  {key === "form" ? (
                    errorText(code)
                  ) : (
                    <a href={`#${fieldId(key)}`} className="underline underline-offset-2">
                      {errorText(code)}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Honeypot: hidden from people and assistive tech; bots tend to fill it. */}
      <div aria-hidden="true" className="absolute -start-[9999px] h-0 w-0 overflow-hidden">
        <label>
          Website
          <input ref={honeypot} type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
        </label>
      </div>

      {/* 1. Faculty & theme */}
      <Section title={kind === "abstract" ? t.forms.sections.faculty : t.forms.sections.faculties} step={1}>
        <div className="mb-6">
          <TextField
            id="group_name"
            label={f.groupName}
            hint={f.groupNameHint}
            value={state.group_name}
            onChange={(v) => set("group_name", v)}
            error={errorText(errors.group_name)}
            required
            maxLength={120}
            dir="auto"
          />
        </div>
        <fieldset id={fieldId(kind === "abstract" ? "faculty_id" : "faculty_ids")} tabIndex={-1} className="outline-none" aria-describedby={describe(kind === "abstract" ? "faculty_id" : "faculty_ids", true)}>
          <legend className="field-label">
            {kind === "abstract" ? f.faculty : f.faculties}
            {req}
          </legend>
          <p id={`hint-${kind === "abstract" ? "faculty_id" : "faculty_ids"}`} className="field-hint mb-3 mt-0">
            {kind === "abstract" ? f.facultyHint : f.facultiesHint}
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {faculties.map((fac) => {
              const checked = kind === "abstract" ? state.faculty_id === fac.id : state.faculty_ids.includes(fac.id);
              return (
                <label
                  key={fac.id}
                  className={`flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border-[1.5px] px-3 py-2.5 text-sm transition-colors has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-accent-500 ${
                    checked ? "border-brand-700 bg-brand-50 font-medium text-brand-900" : "border-line bg-white hover:border-brand-200"
                  }`}
                >
                  <input
                    type={kind === "abstract" ? "radio" : "checkbox"}
                    name={kind === "abstract" ? "faculty" : "faculties"}
                    value={fac.id}
                    checked={checked}
                    className="size-4 shrink-0 accent-brand-700"
                    onChange={(ev) => {
                      if (kind === "abstract") selectFaculties([fac.id]);
                      else
                        selectFaculties(
                          ev.target.checked ? [...state.faculty_ids, fac.id] : state.faculty_ids.filter((x) => x !== fac.id),
                        );
                    }}
                  />
                  <FacultyIcon name={fac.icon} className="size-5 shrink-0 text-brand-700" strokeWidth={1.6} />
                  <span className="leading-snug">{fac.name}</span>
                </label>
              );
            })}
          </div>
          {errors[kind === "abstract" ? "faculty_id" : "faculty_ids"] && (
            <FieldError id={`err-${kind === "abstract" ? "faculty_id" : "faculty_ids"}`}>
              {errorText(errors[kind === "abstract" ? "faculty_id" : "faculty_ids"])}
            </FieldError>
          )}
        </fieldset>

        <div className="mt-6">
          <label htmlFor={fieldId("theme_id")} className="field-label">
            {kind === "abstract" ? f.theme : f.themeProject}
            {req}
          </label>
          <select
            id={fieldId("theme_id")}
            className="input"
            value={state.theme_id}
            onChange={(ev) => set("theme_id", ev.target.value)}
            aria-invalid={errors.theme_id ? true : undefined}
            aria-describedby={describe("theme_id", true)}
          >
            <option value="">{f.themePlaceholder}</option>
            {themeGroups.map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.options.map((th) => (
                  <option key={th.id} value={th.id}>
                    {th.title}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          {selectedFacultyIds.length === 0 && (
            <span id="hint-theme_id" className="field-hint">
              {kind === "abstract" ? f.themeHintSelectFaculty : f.themeHintProjectSelectFaculty}
            </span>
          )}
          {errors.theme_id && <FieldError id="err-theme_id">{errorText(errors.theme_id)}</FieldError>}
        </div>
      </Section>

      {/* 2. Abstract or project details */}
      <Section title={kind === "abstract" ? t.forms.sections.abstract : t.forms.sections.project} step={2}>
        {kind === "project" && (
          <TextField
            id="title"
            label={f.projectTitle}
            value={state.title}
            onChange={(v) => set("title", v)}
            error={errorText(errors.title)}
            required
            maxLength={200}
            dir="auto"
          />
        )}
        <div className={kind === "project" ? "mt-6" : ""}>
          <label htmlFor={fieldId(textKey)} className="field-label">
            {kind === "abstract" ? f.abstract : f.projectDescription}
            {req}
          </label>
          <textarea
            id={fieldId(textKey)}
            className="input"
            dir="auto"
            rows={10}
            value={textValue}
            onChange={(ev) => set(textKey, ev.target.value)}
            aria-invalid={errors[textKey] ? true : undefined}
            aria-describedby={[describe(textKey, true), `count-${textKey}`].filter(Boolean).join(" ")}
          />
          <div className="mt-2 flex flex-wrap items-start justify-between gap-2">
            <span id={`hint-${textKey}`} className="field-hint mt-0">
              {kind === "abstract" ? format(f.abstractHint, { limit: wordLimit }) : format(f.projectDescriptionHint, { limit: wordLimit })}
            </span>
            <span
              id={`count-${textKey}`}
              className={`text-sm font-medium tabular-nums ${over > 0 ? "text-danger-700" : words > wordLimit * 0.9 ? "text-accent-700" : "text-muted"}`}
              aria-live="polite"
              data-testid="word-count"
            >
              {over > 0 ? format(f.wordsOver, { n: over }) : format(f.wordCount, { count: words, limit: wordLimit })}
            </span>
          </div>
          <div className="mt-2 h-1 overflow-hidden rounded-full bg-brand-100" aria-hidden="true">
            <div
              className={`h-full rounded-full transition-[width] ${over > 0 ? "bg-danger-700" : "bg-brand-700"}`}
              style={{ width: `${Math.min(100, (words / wordLimit) * 100)}%` }}
            />
          </div>
          {errors[textKey] && <FieldError id={`err-${textKey}`}>{errorText(errors[textKey])}</FieldError>}
        </div>
      </Section>

      {/* 3. Project links */}
      {kind === "project" && (
        <Section title={t.forms.sections.resources} step={3}>
          <div className="grid gap-6 md:grid-cols-2">
            <TextField
              id="video_url"
              label={f.videoUrl}
              hint={f.videoUrlHint}
              value={state.video_url}
              onChange={(v) => set("video_url", v)}
              error={errorText(errors.video_url)}
              required={settings.requireVideoUrl}
              optionalLabel={t.common.optional}
              type="url"
              inputMode="url"
              dir="ltr"
              placeholder="https://"
            />
            <TextField
              id="github_url"
              label={f.githubUrl}
              hint={f.githubUrlHint}
              value={state.github_url}
              onChange={(v) => set("github_url", v)}
              error={errorText(errors.github_url)}
              required={settings.requireGithubUrl}
              optionalLabel={t.common.optional}
              type="url"
              inputMode="url"
              dir="ltr"
              placeholder="https://github.com/"
            />
          </div>
        </Section>
      )}

      {/* 4. Team & supervisor */}
      <Section title={t.forms.sections.team} step={kind === "project" ? 4 : 3}>
        <div className="grid gap-6 md:grid-cols-2">
          <TextField
            id="supervisor_name"
            label={f.supervisor}
            value={state.supervisor_name}
            onChange={(v) => set("supervisor_name", v)}
            error={errorText(errors.supervisor_name)}
            required
            maxLength={120}
            dir="auto"
          />
          <TextField
            id="whatsapp"
            label={f.whatsapp}
            hint={f.whatsappHint}
            value={state.whatsapp}
            onChange={(v) => set("whatsapp", v)}
            error={errorText(errors.whatsapp)}
            required
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            dir="ltr"
            maxLength={24}
          />
        </div>
      </Section>

      {/* 5. Team members */}
      <Section title={t.forms.sections.members} step={kind === "project" ? 5 : 4}>
        <TeamMembers
          members={state.members}
          onChange={(members) => set("members", members)}
          max={maxMembers}
          errors={errors}
          t={t.forms}
          e={t.errors}
          errorText={errorText}
        />
      </Section>

      <div className="flex flex-col gap-4 border-t border-line pt-8 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted">
          <span className="text-danger-700" aria-hidden="true">*</span> {t.forms.requiredNote}
        </p>
        <button type="submit" className="btn btn-primary min-w-48" disabled={pending} data-testid="submit-button">
          {pending && <span className="size-4 animate-spin rounded-full border-2 border-white/40 border-t-white" aria-hidden="true" />}
          {pending ? t.forms.submit.submitting : kind === "abstract" ? t.forms.submit.abstract : t.forms.submit.project}
        </button>
      </div>
    </form>
  );
}

function Section({ title, step, children }: { title: string; step: number; children: React.ReactNode }) {
  return (
    <section className="card p-6 md:p-8" aria-labelledby={`section-${step}`}>
      <h2 id={`section-${step}`} className="mb-6 flex items-center gap-3 text-lg font-semibold text-brand-900">
        <span className="flex size-7 items-center justify-center rounded-full bg-brand-900 text-sm font-medium text-white tabular-nums" aria-hidden="true">
          {step}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

function TextField({
  id,
  label,
  hint,
  value,
  onChange,
  error,
  required,
  optionalLabel,
  ...rest
}: {
  id: string;
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  required?: boolean;
  optionalLabel?: string;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange" | "value" | "id">) {
  const describedBy = [error ? `err-${id}` : null, hint ? `hint-${id}` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div>
      <label htmlFor={fieldId(id)} className="field-label">
        {label}
        {required ? (
          <span className="text-danger-700" aria-hidden="true"> *</span>
        ) : optionalLabel ? (
          <span className="ms-1 text-sm font-normal text-muted">({optionalLabel})</span>
        ) : null}
      </label>
      <input
        id={fieldId(id)}
        className="input"
        value={value}
        required={required}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        onChange={(ev) => onChange(ev.target.value)}
        {...rest}
      />
      {hint && (
        <span id={`hint-${id}`} className="field-hint">
          {hint}
        </span>
      )}
      {error && <FieldError id={`err-${id}`}>{error}</FieldError>}
    </div>
  );
}
