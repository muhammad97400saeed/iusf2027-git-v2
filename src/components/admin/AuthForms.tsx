"use client";

import Link from "next/link";
import { ActionForm, SubmitButton } from "./ActionForm";
import { Input } from "./Fields";
import { requestPasswordReset, setupSuperAdmin, signIn, updatePassword } from "@/actions/admin/auth";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/lib/auth/password";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";

export function LoginForm({ locale, next, t }: { locale: string; next: string; t: Dictionary["admin"]["login"] }) {
  return (
    <ActionForm action={signIn} locale={locale} hidden={{ next }} className="space-y-5" messagePosition="top">
      {(state) => (
        <>
          <Input name="email" label={t.email} type="email" autoComplete="username" required state={state} dir="ltr" />
          <Input name="password" label={t.password} type="password" autoComplete="current-password" required state={state} dir="ltr" />
          <SubmitButton className="btn btn-primary w-full" pendingLabel={t.signingIn}>
            {t.submit}
          </SubmitButton>
          <p className="text-center text-sm">
            <Link href={`/${locale}/admin/forgot-password`} className="text-brand-700 underline underline-offset-4">
              {t.forgot}
            </Link>
          </p>
        </>
      )}
    </ActionForm>
  );
}

export function ForgotForm({ locale, t, emailLabel }: { locale: string; t: Dictionary["admin"]["forgot"]; emailLabel: string }) {
  return (
    <ActionForm action={requestPasswordReset} locale={locale} className="space-y-5" messagePosition="top">
      {(state) => (
        <>
          <Input name="email" label={emailLabel} type="email" autoComplete="username" required state={state} dir="ltr" />
          <SubmitButton className="btn btn-primary w-full">{t.submit}</SubmitButton>
          <p className="text-center text-sm">
            <Link href={`/${locale}/admin/login`} className="text-brand-700 underline underline-offset-4">
              {t.back}
            </Link>
          </p>
        </>
      )}
    </ActionForm>
  );
}

export function ResetForm({ locale, t, continueHref }: { locale: string; t: Dictionary["admin"]["reset"]; continueHref?: string }) {
  return (
    <ActionForm action={updatePassword} locale={locale} className="space-y-5" messagePosition="top">
      {(state) =>
        state.ok ? (
          <Link href={continueHref ?? `/${locale}/admin`} className="btn btn-primary w-full">
            {t.continue}
          </Link>
        ) : (
          <>
            <Input name="password" label={t.password} hint={t.hint} type="password" autoComplete="new-password" minLength={PASSWORD_MIN_LENGTH} maxLength={PASSWORD_MAX_LENGTH} required state={state} dir="ltr" />
            <Input name="confirm" label={t.confirm} type="password" autoComplete="new-password" minLength={PASSWORD_MIN_LENGTH} maxLength={PASSWORD_MAX_LENGTH} required state={state} dir="ltr" />
            <SubmitButton className="btn btn-primary w-full">{t.submit}</SubmitButton>
          </>
        )
      }
    </ActionForm>
  );
}

export function SetupForm({ locale, t, reset }: { locale: string; t: Dictionary["admin"]["setup"]; reset: Dictionary["admin"]["reset"] }) {
  return (
    <ActionForm action={setupSuperAdmin} locale={locale} className="space-y-5" messagePosition="top">
      {(state) => (
        <>
          <Input name="token" label={t.token} hint={t.tokenHint} type="password" autoComplete="off" required state={state} dir="ltr" />
          <Input name="full_name" label={t.fullName} autoComplete="name" required state={state} />
          <Input name="email" label={t.email} type="email" autoComplete="username" required state={state} dir="ltr" />
          <Input name="password" label={t.password} hint={reset.hint} type="password" autoComplete="new-password" minLength={PASSWORD_MIN_LENGTH} maxLength={PASSWORD_MAX_LENGTH} required state={state} dir="ltr" />
          <Input name="confirm" label={t.confirm} type="password" autoComplete="new-password" minLength={PASSWORD_MIN_LENGTH} maxLength={PASSWORD_MAX_LENGTH} required state={state} dir="ltr" />
          <SubmitButton className="btn btn-primary w-full" pendingLabel={t.working}>
            {t.submit}
          </SubmitButton>
        </>
      )}
    </ActionForm>
  );
}
