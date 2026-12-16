"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { CircleAlert, KeyRound, MessageSquareText, UserRound } from "lucide-react";
import { trackSubmission, type TrackResult } from "@/actions/track";
import { TRACK_REF_KEY } from "@/components/forms/Confirmation";
import { StatusBadge } from "@/components/admin/StatusBadge";
import { pick, type Locale } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";

function Submit({ label, pending }: { label: string; pending: string }) {
  const { pending: busy } = useFormStatus();
  return (
    <button type="submit" className="btn btn-accent w-full sm:w-auto" disabled={busy}>
      {busy && <span className="size-4 animate-spin rounded-full border-2 border-current/30 border-t-current" aria-hidden="true" />}
      {busy ? pending : label}
    </button>
  );
}

export function TrackForm({
  locale,
  t,
  statuses,
}: {
  locale: Locale;
  t: Dictionary["track"];
  statuses: Dictionary["statuses"];
}) {
  const [state, action] = useActionState<TrackResult | null, FormData>(trackSubmission, null);
  const [method, setMethod] = useState<"key" | "leader">("key");
  const [reference, setReference] = useState("");
  const resultRef = useRef<HTMLDivElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(TRACK_REF_KEY);
      // eslint-disable-next-line react-hooks/set-state-in-effect -- prefill from the confirmation page after hydration
      if (saved) setReference(saved);
    } catch {
      /* storage unavailable */
    }
  }, []);

  useEffect(() => {
    if (state?.ok) resultRef.current?.focus();
    else if (state) errorRef.current?.focus();
  }, [state]);

  const date = (iso: string) =>
    new Date(iso).toLocaleString(locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB", {
      timeZone: "Africa/Cairo",
      dateStyle: "medium",
      timeStyle: "short",
    });

  if (state?.ok) {
    const s = state.submission;
    return (
      <div ref={resultRef} tabIndex={-1} className="card overflow-hidden outline-none" aria-labelledby="track-result">
        <div className="border-b border-line bg-brand-50 px-6 py-6 md:px-8">
          <p className="text-sm text-muted">
            {s.type === "abstract" ? t.result.abstract : t.result.project} — <span className="ltr-isolate">{s.reference_code}</span>
          </p>
          <h2 id="track-result" className="mt-2 flex flex-wrap items-center gap-3 text-xl font-semibold text-brand-900">
            {t.result.heading}
            <StatusBadge status={s.status} label={statuses[s.status]} />
          </h2>
          <p className="mt-2 max-w-[60ch]">{t.statusHelp[s.status]}</p>
        </div>
        <div className="space-y-8 px-6 py-6 md:px-8">
          {s.team_message && (
            <section className="rounded-md border-s-4 border-accent-500 bg-accent-100/60 px-4 py-3" aria-labelledby="team-message">
              <h3 id="team-message" className="flex items-center gap-2 text-sm font-semibold text-brand-900">
                <MessageSquareText className="size-4" aria-hidden="true" />
                {t.result.message}
              </h3>
              <p className="mt-1 whitespace-pre-wrap" dir="auto">
                {s.team_message}
              </p>
            </section>
          )}
          <dl className="grid gap-x-8 gap-y-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted">{t.result.group}</dt>
              <dd className="mt-0.5 font-medium" dir="auto">{s.group_name}</dd>
            </div>
            {s.title && (
              <div>
                <dt className="text-muted">{t.result.title}</dt>
                <dd className="mt-0.5 font-medium" dir="auto">{s.title}</dd>
              </div>
            )}
            <div>
              <dt className="text-muted">{s.faculties.length > 1 ? t.result.faculties : t.result.faculty}</dt>
              <dd className="mt-0.5 font-medium">{s.faculties.map((f) => pick(f, "name", locale)).join(locale === "ar" ? "، " : ", ")}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-muted">{t.result.themes}</dt>
              <dd className="mt-0.5 font-medium">
                <ul className="list-inside list-disc space-y-1">
                  {s.themes.map((th) => (
                    <li key={th.id}>{pick(th, "title", locale)}</li>
                  ))}
                </ul>
              </dd>
            </div>
            <div>
              <dt className="text-muted">{t.result.members}</dt>
              <dd className="mt-0.5 font-medium tabular-nums">{s.member_count}</dd>
            </div>
            <div>
              <dt className="text-muted">{t.result.submitted}</dt>
              <dd className="mt-0.5 font-medium">{date(s.submitted_at)}</dd>
            </div>
          </dl>
          <section aria-labelledby="timeline">
            <h3 id="timeline" className="mb-3 text-sm font-semibold text-brand-900">
              {t.result.timeline}
            </h3>
            <ol className="space-y-3 border-s-2 border-brand-200 ps-5">
              {[...s.timeline].reverse().map((h, i) => (
                <li key={`${h.at}-${i}`} className="relative text-sm">
                  <span className="absolute -start-[1.6rem] top-1.5 size-2.5 rounded-full bg-brand-700 ring-4 ring-white" aria-hidden="true" />
                  <span className="font-medium">{statuses[h.status]}</span>
                  <span className="block text-muted">{date(h.at)}</span>
                </li>
              ))}
            </ol>
          </section>
          <p className="text-xs text-muted">{t.privacy}</p>
          <button type="button" className="btn btn-secondary" onClick={() => window.location.reload()}>
            {t.result.another}
          </button>
        </div>
      </div>
    );
  }

  const err = state && !state.ok ? t.errors[state.error] : null;
  return (
    <form action={action} className="card space-y-6 p-6 md:p-8" noValidate>
      {err && (
        <p ref={errorRef} tabIndex={-1} role="alert" key={state && !state.ok ? state.ts : 0} className="flex items-start gap-2 rounded-md bg-danger-50 px-4 py-3 text-sm font-medium text-danger-700 outline-none">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {err}
        </p>
      )}
      <div className="hidden" aria-hidden="true">
        <label>
          Website <input type="text" name="website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <div>
        <label htmlFor="trk-reference" className="field-label">
          {t.reference}
        </label>
        <input
          id="trk-reference"
          name="reference"
          className="input max-w-sm font-mono uppercase tracking-wider"
          dir="ltr"
          autoComplete="off"
          spellCheck={false}
          placeholder="IUSF27-A-XXXXXX"
          value={reference}
          onChange={(e) => setReference(e.target.value)}
          required
          aria-describedby="trk-reference-hint"
        />
        <span id="trk-reference-hint" className="field-hint">
          {t.referenceHint}
        </span>
      </div>

      <fieldset>
        <legend className="field-label">{t.method}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          {(["key", "leader"] as const).map((m) => (
            <label
              key={m}
              className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-sm border px-4 text-sm font-medium ${
                method === m ? "border-brand-700 bg-brand-50 text-brand-900" : "border-line-strong/50 hover:bg-brand-50"
              }`}
            >
              <input type="radio" name="method" value={m} checked={method === m} onChange={() => setMethod(m)} className="size-4 accent-brand-700" />
              {m === "key" ? <KeyRound className="size-4" aria-hidden="true" /> : <UserRound className="size-4" aria-hidden="true" />}
              {m === "key" ? t.byKey : t.byLeader}
            </label>
          ))}
        </div>
      </fieldset>

      {method === "key" ? (
        <div>
          <label htmlFor="trk-key" className="field-label">
            {t.key}
          </label>
          <input
            id="trk-key"
            name="key"
            type="password"
            className="input max-w-sm font-mono tracking-widest"
            dir="ltr"
            autoComplete="off"
            spellCheck={false}
            placeholder="XXXX-XXXX-XXXX"
            required
            aria-describedby="trk-key-hint"
          />
          <span id="trk-key-hint" className="field-hint">
            {t.keyHint}
          </span>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="trk-student" className="field-label">
              {t.studentId}
            </label>
            <input id="trk-student" name="student_id" className="input" dir="ltr" autoComplete="off" required />
          </div>
          <div>
            <label htmlFor="trk-whatsapp" className="field-label">
              {t.whatsapp}
            </label>
            <input id="trk-whatsapp" name="whatsapp" type="tel" inputMode="tel" className="input" dir="ltr" autoComplete="off" required />
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line pt-6">
        <p className="max-w-[48ch] text-xs text-muted">{t.privacy}</p>
        <Submit label={t.submit} pending={t.checking} />
      </div>
    </form>
  );
}
