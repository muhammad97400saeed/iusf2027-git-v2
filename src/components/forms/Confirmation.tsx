"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, CircleCheckBig, Copy, Download, ExternalLink, KeyRound, MessageCircle, Printer, Search } from "lucide-react";
import { format } from "@/lib/i18n/config";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";

export interface SummaryRow {
  label: string;
  value: React.ReactNode;
  /** The value in the downloaded receipt, when `value` is not a string. */
  text?: string;
}

function CopyButton({ value, common, label }: { value: string; common: Dictionary["common"]; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="btn btn-sm border border-white/40 text-white hover:bg-white/10 no-print"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          /* clipboard unavailable */
        }
      }}
    >
      {copied ? <Check className="size-4" aria-hidden="true" /> : <Copy className="size-4" aria-hidden="true" />}
      <span aria-live="polite">{copied ? common.copied : common.copy}</span>
      {label && <span className="sr-only">{label}</span>}
    </button>
  );
}

export const TRACK_REF_KEY = "iusf2027-track-ref";

export function Confirmation({
  kind,
  reference,
  trackingKey,
  accountEmail,
  duplicate,
  rows,
  nextSteps,
  t,
  common,
  locale,
  onReset,
}: {
  kind: "abstract" | "project";
  reference: string;
  trackingKey: string | null;
  accountEmail: string | null;
  duplicate: boolean;
  rows: SummaryRow[];
  nextSteps: string;
  t: Dictionary["forms"]["confirmation"];
  common: Dictionary["common"];
  locale: string;
  onReset: () => void;
}) {
  const [receivedAt] = useState(() => new Date());
  const trackUrl = () => `${window.location.origin}/${locale}/track`;
  const rememberRef = () => {
    try {
      sessionStorage.setItem(TRACK_REF_KEY, reference);
    } catch {
      /* storage unavailable */
    }
  };

  function downloadReceipt() {
    const typeLabel = kind === "abstract" ? t.abstractSubtitle : t.projectSubtitle;
    const lines = [
      t.receiptTitle,
      "",
      `${t.referenceLabel}: ${reference}`,
      ...(trackingKey ? [`${t.trackingKeyLabel}: ${trackingKey}`] : []),
      `${t.receiptType}: ${typeLabel}`,
      `${t.receiptDate}: ${receivedAt.toLocaleString(locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB", { timeZone: "Africa/Cairo" })}`,
      "",
      ...rows.flatMap((r) => {
        const text = r.text ?? (typeof r.value === "string" ? r.value : null);
        return text === null ? [] : [`${r.label}: ${text}`];
      }),
      "",
      format(t.receiptTrack, { url: trackUrl() }),
      ...(trackingKey ? ["", t.trackingKeyHint] : []),
    ];
    const blob = new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${reference}-receipt.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function shareOnWhatsapp() {
    // Only the reference and the tracking page — never the tracking key.
    const text = format(t.shareText, { ref: reference, url: trackUrl() });
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  }

  return (
    <section aria-labelledby="confirm-title" className="card overflow-hidden" tabIndex={-1} id="confirmation">
      <div className="bg-brand-900 px-6 py-8 text-white md:px-10 md:py-10">
        <p className="flex items-center gap-2 text-accent-300">
          <CircleCheckBig className="size-5" aria-hidden="true" />
          <span className="text-sm font-medium">{kind === "abstract" ? t.abstractSubtitle : t.projectSubtitle}</span>
        </p>
        <h2 id="confirm-title" className="mt-3 text-2xl font-semibold md:text-3xl">
          {t.title}
        </h2>
        <div className="mt-6 grid gap-6 md:grid-cols-2">
          <div>
            <p className="text-sm text-brand-200">{t.referenceLabel}</p>
            <div className="mt-1 flex flex-wrap items-center gap-3">
              <p className="text-[clamp(1.6rem,4.5vw,2.25rem)] font-semibold tracking-wider tabular-nums ltr-isolate" data-testid="reference-code">
                {reference}
              </p>
              <CopyButton value={reference} common={common} label={t.referenceLabel} />
            </div>
          </div>
          {trackingKey && (
            <div>
              <p className="flex items-center gap-1.5 text-sm text-brand-200">
                <KeyRound className="size-4" aria-hidden="true" />
                {t.trackingKeyLabel}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-3">
                <p className="font-mono text-[clamp(1.4rem,4vw,2rem)] font-semibold tracking-widest ltr-isolate" data-testid="tracking-key">
                  {trackingKey}
                </p>
                <CopyButton value={trackingKey} common={common} label={t.trackingKeyLabel} />
              </div>
            </div>
          )}
        </div>
        {trackingKey && (
          <p className="mt-5 max-w-[70ch] rounded-sm border-s-4 border-accent-500 bg-white/5 px-4 py-3 text-sm text-brand-100">
            <strong className="block font-semibold text-white">{t.keepSafe}</strong>
            {t.trackingKeyHint}
          </p>
        )}
      </div>

      <div className="space-y-8 px-6 py-8 md:px-10">
        {duplicate && (
          <p className="rounded-md bg-accent-100 px-4 py-3 text-sm font-medium text-accent-700" role="status">
            {t.duplicateNotice} {!trackingKey && t.noKeyDuplicate}
          </p>
        )}
        {accountEmail && <p className="text-sm text-muted">{format(t.linkedAccount, { email: accountEmail })}</p>}
        <p className="max-w-[60ch] text-md">{nextSteps}</p>

        <div>
          <h3 className="text-md font-semibold text-brand-900">{t.summary}</h3>
          <dl className="mt-4 divide-y divide-line border-y border-line">
            {rows.map((row) => (
              <div key={row.label} className="grid gap-1 py-3 sm:grid-cols-[12rem_1fr] sm:gap-4">
                <dt className="text-sm text-muted">{row.label}</dt>
                <dd className="text-sm text-ink [overflow-wrap:anywhere]">{row.value}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="flex flex-wrap gap-3 no-print">
          <Link href={`/${locale}/track`} className="btn btn-primary" onClick={rememberRef}>
            <Search className="size-4" aria-hidden="true" />
            {t.trackLink}
          </Link>
          <button type="button" className="btn btn-secondary" onClick={downloadReceipt}>
            <Download className="size-4" aria-hidden="true" />
            {t.downloadReceipt}
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => window.print()}>
            <Printer className="size-4" aria-hidden="true" />
            {common.print}
          </button>
          <button type="button" className="btn btn-secondary" onClick={shareOnWhatsapp}>
            <MessageCircle className="size-4" aria-hidden="true" />
            {t.shareWhatsapp}
          </button>
          <button type="button" className="btn btn-quiet" onClick={onReset}>
            {t.submitAnother}
          </button>
          <Link href={`/${locale}`} className="btn btn-quiet">
            {t.backHome}
          </Link>
        </div>
      </div>
    </section>
  );
}

export function ExternalUrl({ href }: { href: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-brand-700 underline underline-offset-4 ltr-isolate">
      {href}
      <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
    </a>
  );
}
