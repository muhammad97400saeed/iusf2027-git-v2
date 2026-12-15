"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { CircleAlert, MailCheck } from "lucide-react";
import { requestStudentCode, verifyStudentCode } from "@/actions/student";
import { initialActionState } from "@/lib/action-state";
import { format } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";

function Submit({ label, pending, className = "btn btn-accent w-full" }: { label: string; pending: string; className?: string }) {
  const { pending: busy } = useFormStatus();
  return (
    <button type="submit" className={className} disabled={busy}>
      {busy && <span className="size-4 animate-spin rounded-full border-2 border-current/30 border-t-current" aria-hidden="true" />}
      {busy ? pending : label}
    </button>
  );
}

export function StudentSignIn({
  locale,
  next,
  domain,
  linkError,
  t,
}: {
  locale: string;
  next: string;
  domain: string | null;
  linkError: boolean;
  t: Dictionary["account"];
}) {
  const [sent, request] = useActionState(requestStudentCode, initialActionState);
  const [verified, verify] = useActionState(verifyStudentCode, initialActionState);
  const email = sent.ok ? String(sent.data?.email ?? "") : "";

  if (sent.ok && email) {
    return (
      <div className="space-y-5">
        <p className="flex items-start gap-2 rounded-md bg-verdigris-100 px-4 py-3 text-sm text-verdigris-700" role="status">
          <MailCheck className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {sent.message}
        </p>
        <form action={verify} className="space-y-4" noValidate>
          <input type="hidden" name="locale" value={locale} />
          <input type="hidden" name="next" value={next} />
          <input type="hidden" name="email" value={email} />
          <div>
            <label htmlFor="otp-code" className="field-label">
              {t.code}
            </label>
            <input
              id="otp-code"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              className="input max-w-48 text-center font-mono text-xl tracking-[0.4em]"
              dir="ltr"
              required
              aria-invalid={verified.fieldErrors?.code ? true : undefined}
              aria-describedby={verified.fieldErrors?.code ? "otp-error" : undefined}
            />
            {verified.fieldErrors?.code && (
              <span id="otp-error" className="field-error">
                {verified.fieldErrors.code}
              </span>
            )}
          </div>
          {!verified.ok && verified.ts > 0 && !verified.fieldErrors?.code && (
            <p className="text-sm text-danger-700" role="alert">
              {verified.message}
            </p>
          )}
          <Submit label={t.verify} pending={t.verifying} />
        </form>
        <button type="button" className="btn btn-quiet w-full" onClick={() => window.location.reload()}>
          {t.useDifferent}
        </button>
      </div>
    );
  }

  return (
    <form action={request} className="space-y-5" noValidate>
      <input type="hidden" name="locale" value={locale} />
      <input type="hidden" name="next" value={next} />
      {(linkError || (!sent.ok && sent.ts > 0)) && (
        <p className="flex items-start gap-2 rounded-md bg-danger-50 px-4 py-3 text-sm font-medium text-danger-700" role="alert">
          <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {!sent.ok && sent.ts > 0 ? sent.message : t.linkError}
        </p>
      )}
      <div>
        <label htmlFor="student-email" className="field-label">
          {t.email}
        </label>
        <input
          id="student-email"
          name="email"
          type="email"
          autoComplete="email"
          className="input"
          dir="ltr"
          required
          aria-describedby={domain ? "student-email-hint" : undefined}
          aria-invalid={sent.fieldErrors?.email ? true : undefined}
        />
        {domain && (
          <span id="student-email-hint" className="field-hint">
            {format(t.domainHint, { domain })}
          </span>
        )}
      </div>
      <Submit label={t.sendCode} pending={t.sending} />
    </form>
  );
}
