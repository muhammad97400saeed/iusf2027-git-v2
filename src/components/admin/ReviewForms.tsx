"use client";

import { ActionForm, SubmitButton } from "./ActionForm";
import { assignReviewer, saveReview, setNotes, setStatus, setTeamMessage } from "@/actions/admin/submissions";
import { RECOMMENDATIONS, SUBMISSION_STATUSES, type ReviewRecommendation, type SubmissionStatus } from "@/lib/data/types";
import { format } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";

export function StatusForm({
  type,
  id,
  current,
  locale,
  t,
  statuses,
}: {
  type: string;
  id: string;
  current: SubmissionStatus;
  locale: string;
  t: Dictionary["admin"]["detail"];
  statuses: Dictionary["statuses"];
}) {
  return (
    <ActionForm action={setStatus} locale={locale} hidden={{ type, ids: id, single: "1" }} resetOnSuccess className="space-y-3">
      <label className="block text-sm">
        <span className="field-label text-sm">{t.status}</span>
        <select name="status" defaultValue={current} className="input" key={current}>
          {SUBMISSION_STATUSES.map((s) => (
            <option key={s} value={s}>{statuses[s]}</option>
          ))}
        </select>
      </label>
      <label className="block text-sm">
        <span className="field-label text-sm">{t.note}</span>
        <textarea name="note" rows={2} maxLength={2000} className="input !min-h-0" />
      </label>
      <SubmitButton className="btn btn-primary w-full">{t.saveStatus}</SubmitButton>
    </ActionForm>
  );
}

export function NotesForm({ type, id, notes, locale, t }: { type: string; id: string; notes: string; locale: string; t: Dictionary["admin"]["detail"] }) {
  return (
    <ActionForm action={setNotes} locale={locale} hidden={{ type, id }} className="space-y-3">
      <label className="block text-sm">
        <span className="field-label text-sm">{t.notes}</span>
        <textarea name="notes" rows={4} maxLength={5000} defaultValue={notes} className="input !min-h-0" />
        <span className="field-hint">{t.notesHint}</span>
      </label>
      <SubmitButton className="btn btn-secondary w-full">{t.saveNotes}</SubmitButton>
    </ActionForm>
  );
}

export function DeleteSubmissionButton({ label, confirm }: { label: string; confirm: string }) {
  return (
    <button
      type="submit"
      className="btn btn-danger w-full"
      onClick={(e) => {
        if (!window.confirm(confirm)) e.preventDefault();
      }}
    >
      {label}
    </button>
  );
}

export function TeamMessageForm({ type, id, message, locale, t }: { type: string; id: string; message: string; locale: string; t: Dictionary["admin"]["detail"] }) {
  return (
    <ActionForm action={setTeamMessage} locale={locale} hidden={{ type, id }} className="space-y-3">
      <label className="block text-sm">
        <span className="field-label text-sm">{t.teamMessage}</span>
        <textarea name="message" rows={3} maxLength={2000} defaultValue={message} className="input !min-h-0" dir="auto" />
        <span className="field-hint">{t.teamMessageHint}</span>
      </label>
      <SubmitButton className="btn btn-secondary w-full">{t.saveMessage}</SubmitButton>
    </ActionForm>
  );
}

export function EvaluationForm({
  type,
  id,
  current,
  locale,
  t,
}: {
  type: string;
  id: string;
  current: { recommendation: ReviewRecommendation; score: number | null; comments: string | null } | null;
  locale: string;
  t: Dictionary["admin"]["detail"];
}) {
  return (
    <ActionForm action={saveReview} locale={locale} hidden={{ type, id }} className="space-y-4">
      {(state) => (
        <>
          <fieldset>
            <legend className="field-label text-sm">{t.recommendation}</legend>
            <div className="space-y-1">
              {RECOMMENDATIONS.map((r) => (
                <label key={r} className="flex min-h-9 cursor-pointer items-center gap-2 text-sm">
                  <input type="radio" name="recommendation" value={r} defaultChecked={current?.recommendation === r} required className="size-4 accent-brand-700" />
                  {t.recommendations[r]}
                </label>
              ))}
            </div>
            {state.fieldErrors?.recommendation && <span className="field-error">{state.fieldErrors.recommendation}</span>}
          </fieldset>
          <label className="block text-sm">
            <span className="field-label text-sm">{t.score}</span>
            <input
              type="number"
              name="score"
              min={1}
              max={10}
              step={1}
              defaultValue={current?.score ?? ""}
              className="input max-w-32"
              aria-invalid={state.fieldErrors?.score ? true : undefined}
            />
            {state.fieldErrors?.score && <span className="field-error">{state.fieldErrors.score}</span>}
          </label>
          <label className="block text-sm">
            <span className="field-label text-sm">{t.comments}</span>
            <textarea name="comments" rows={5} maxLength={5000} defaultValue={current?.comments ?? ""} className="input !min-h-0" dir="auto" />
          </label>
          <SubmitButton className="btn btn-primary w-full">{t.saveReview}</SubmitButton>
        </>
      )}
    </ActionForm>
  );
}

export function AssignmentsPanel({
  type,
  id,
  assigned,
  options,
  locale,
  t,
  s,
}: {
  type: string;
  id: string;
  assigned: { reviewer_id: string; name: string }[];
  options: { user_id: string; name: string; open: number }[];
  locale: string;
  t: Dictionary["admin"]["detail"];
  s: Dictionary["admin"]["submissions"];
}) {
  const available = options.filter((o) => !assigned.some((a) => a.reviewer_id === o.user_id));
  return (
    <div className="space-y-4">
      {assigned.length === 0 ? (
        <p className="text-sm text-muted">{t.noReviewers}</p>
      ) : (
        <ul className="space-y-2">
          {assigned.map((a) => (
            <li key={a.reviewer_id} className="flex items-center justify-between gap-2 rounded-md bg-brand-50 px-3 py-2 text-sm">
              <span className="font-medium">{a.name}</span>
              <ActionForm action={assignReviewer} locale={locale} hidden={{ type, ids: id, reviewer: a.reviewer_id, intent: "remove" }} messagePosition="none">
                <SubmitButton className="btn btn-quiet btn-sm !min-h-8 !px-2">
                  <span aria-hidden="true">×</span>
                  <span className="sr-only">{format(t.removeReviewer, { name: a.name })}</span>
                </SubmitButton>
              </ActionForm>
            </li>
          ))}
        </ul>
      )}
      {available.length > 0 && (
        <ActionForm action={assignReviewer} locale={locale} hidden={{ type, ids: id, intent: "add" }} className="flex items-end gap-2">
          <label className="min-w-0 flex-1 text-sm">
            <span className="field-label text-sm">{t.addReviewer}</span>
            <select name="reviewer" defaultValue="" className="input" required>
              <option value="" disabled>
                {s.chooseReviewer}
              </option>
              {available.map((o) => (
                <option key={o.user_id} value={o.user_id}>
                  {format(s.reviewerOption, { name: o.name, n: o.open })}
                </option>
              ))}
            </select>
          </label>
          <SubmitButton className="btn btn-secondary">{s.assign}</SubmitButton>
        </ActionForm>
      )}
      {available.length === 0 && <p className="text-sm text-muted">{t.noReviewerOptions}</p>}
    </div>
  );
}
