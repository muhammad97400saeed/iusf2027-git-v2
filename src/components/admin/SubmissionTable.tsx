"use client";

import Link from "next/link";
import { useState } from "react";
import { Crown, ExternalLink } from "lucide-react";
import { ActionForm, SubmitButton } from "./ActionForm";
import { StatusBadge } from "./StatusBadge";
import { assignReviewer, setStatus } from "@/actions/admin/submissions";
import { format } from "@/lib/i18n/config";
import { SUBMISSION_STATUSES, type SubmissionStatus } from "@/lib/data/types";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";

export interface TableRow {
  id: string;
  reference: string;
  group: string;
  faculties: string;
  themes: string[];
  title?: string;
  leader: string;
  members: number;
  status: SubmissionStatus;
  submitted: string;
  video?: string | null;
  github?: string | null;
  reviewers: string;
  score: string;
  myReview: string | null;
}

export interface TablePermissions {
  decide: boolean;
  assign: boolean;
  showReviews: boolean;
  isReviewer: boolean;
}

export function SubmissionTable({
  type,
  locale,
  rows,
  t,
  statuses,
  can,
  reviewers,
}: {
  type: "abstract" | "project";
  locale: string;
  rows: TableRow[];
  t: Dictionary["admin"];
  statuses: Dictionary["statuses"];
  can: TablePermissions;
  reviewers: { user_id: string; name: string; open: number }[];
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const c = t.submissions.columns;
  const all = rows.length > 0 && selected.length === rows.length;
  const toggle = (id: string) => setSelected((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]));
  const base = `/${locale}/admin/${type === "project" ? "projects" : "abstracts"}`;

  return (
    <div className="card overflow-hidden">
      {(can.decide || can.assign) && (
        <div className="space-y-3 border-b border-line bg-brand-50/60 p-3">
          <p className="text-sm font-medium text-brand-900" aria-live="polite">
            {format(t.submissions.selected, { n: selected.length })}
          </p>
          {can.decide && (
            <ActionForm action={setStatus} locale={locale} hidden={{ type }} messagePosition="top" className="space-y-2">
              {selected.map((id) => (
                <input key={id} type="hidden" name="ids" value={id} />
              ))}
              <div className="flex flex-wrap items-end gap-3">
                <label className="text-sm">
                  <span className="sr-only">{t.submissions.bulkStatus}</span>
                  <select name="status" className="input !min-h-10 !py-1.5 text-sm" defaultValue="under_review" disabled={!selected.length}>
                    {SUBMISSION_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {t.submissions.setStatus} {statuses[s]}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="min-w-48 flex-1 text-sm">
                  <span className="sr-only">{t.submissions.noteOptional}</span>
                  <input name="note" className="input !min-h-10 !py-1.5 text-sm" placeholder={t.submissions.noteOptional} disabled={!selected.length} />
                </label>
                {selected.length > 0 && <SubmitButton className="btn btn-primary btn-sm">{t.submissions.apply}</SubmitButton>}
              </div>
            </ActionForm>
          )}
          {can.assign && (
            <ActionForm action={assignReviewer} locale={locale} hidden={{ type }} messagePosition="top" className="space-y-2">
              {selected.map((id) => (
                <input key={id} type="hidden" name="ids" value={id} />
              ))}
              <div className="flex flex-wrap items-end gap-3">
                <label className="text-sm">
                  <span className="sr-only">{t.submissions.bulkAssign}</span>
                  <select name="reviewer" className="input !min-h-10 !py-1.5 text-sm" defaultValue="" disabled={!selected.length}>
                    <option value="" disabled>
                      {t.submissions.bulkAssign}
                    </option>
                    {reviewers.map((r) => (
                      <option key={r.user_id} value={r.user_id}>
                        {format(t.submissions.reviewerOption, { name: r.name, n: r.open })}
                      </option>
                    ))}
                  </select>
                </label>
                {selected.length > 0 && (
                  <>
                    <SubmitButton className="btn btn-primary btn-sm" name="intent" value="add">
                      {t.submissions.assign}
                    </SubmitButton>
                    <SubmitButton className="btn btn-quiet btn-sm" name="intent" value="remove">
                      {t.submissions.unassign}
                    </SubmitButton>
                  </>
                )}
              </div>
            </ActionForm>
          )}
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[960px] text-sm">
          <thead className="bg-white text-muted">
            <tr className="border-b border-line">
              {(can.decide || can.assign) && <th className="w-10 px-3 py-3">
                <input
                  type="checkbox"
                  className="size-4 accent-brand-700"
                  aria-label={t.submissions.selectAll}
                  checked={all}
                  onChange={() => setSelected(all ? [] : rows.map((r) => r.id))}
                />
              </th>}
              <th className="px-3 py-3 text-start font-medium">{c.reference}</th>
              <th className="px-3 py-3 text-start font-medium">{type === "project" ? c.title : c.group}</th>
              <th className="px-3 py-3 text-start font-medium">{type === "project" ? c.faculties : c.faculty}</th>
              <th className="px-3 py-3 text-start font-medium">{c.themes}</th>
              <th className="px-3 py-3 text-start font-medium">{c.leader}</th>
              <th className="px-3 py-3 text-end font-medium">{c.members}</th>
              {type === "project" && <th className="px-3 py-3 text-start font-medium">{c.links}</th>}
              {can.showReviews && <th className="px-3 py-3 text-start font-medium">{c.reviewers}</th>}
              {can.showReviews && <th className="px-3 py-3 text-end font-medium">{c.score}</th>}
              {can.isReviewer && <th className="px-3 py-3 text-start font-medium">{c.myReview}</th>}
              <th className="px-3 py-3 text-start font-medium">{c.status}</th>
              <th className="px-3 py-3 text-start font-medium">{c.submitted}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={`border-b border-line last:border-0 hover:bg-brand-50/50 ${selected.includes(r.id) ? "bg-brand-50" : ""}`}>
                {(can.decide || can.assign) && <td className="px-3 py-3">
                  <input
                    type="checkbox"
                    className="size-4 accent-brand-700"
                    aria-label={`${c.select} ${r.reference}`}
                    checked={selected.includes(r.id)}
                    onChange={() => toggle(r.id)}
                  />
                </td>}
                <td className="whitespace-nowrap px-3 py-3">
                  <Link href={`${base}/${r.id}`} className="font-medium text-brand-700 underline-offset-4 hover:underline ltr-isolate">
                    {r.reference}
                  </Link>
                </td>
                <td className="max-w-56 px-3 py-3">
                  <span className="block truncate font-medium text-ink" title={r.title ?? r.group}>{r.title ?? r.group}</span>
                  {r.title && <span className="block truncate text-xs text-muted">{r.group}</span>}
                </td>
                <td className="max-w-52 px-3 py-3 text-muted">
                  <span className="line-clamp-2">{r.faculties}</span>
                </td>
                <td className="max-w-64 px-3 py-3 text-muted">
                  <ul className="space-y-1">
                    {r.themes.map((th) => (
                      <li key={th} className="line-clamp-2" title={th}>{th}</li>
                    ))}
                  </ul>
                </td>
                <td className="max-w-44 px-3 py-3">
                  <span className="flex items-center gap-1.5">
                    <Crown className="size-3.5 shrink-0 text-verdigris-600" aria-hidden="true" />
                    <span className="truncate">{r.leader}</span>
                  </span>
                </td>
                <td className="px-3 py-3 text-end tabular-nums">{r.members}</td>
                {type === "project" && (
                  <td className="whitespace-nowrap px-3 py-3">
                    <span className="flex gap-3">
                      {r.video && (
                        <a href={r.video} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-brand-700 hover:underline">
                          Video <ExternalLink className="size-3" aria-hidden="true" />
                        </a>
                      )}
                      {r.github && (
                        <a href={r.github} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-brand-700 hover:underline">
                          GitHub <ExternalLink className="size-3" aria-hidden="true" />
                        </a>
                      )}
                    </span>
                  </td>
                )}
                {can.showReviews && <td className="max-w-40 px-3 py-3 text-muted"><span className="line-clamp-2">{r.reviewers || "—"}</span></td>}
                {can.showReviews && <td className="px-3 py-3 text-end tabular-nums">{r.score}</td>}
                {can.isReviewer && <td className="px-3 py-3 text-muted">{r.myReview ?? t.submissions.notReviewed}</td>}
                <td className="px-3 py-3">
                  <StatusBadge status={r.status} label={statuses[r.status]} />
                </td>
                <td className="whitespace-nowrap px-3 py-3 text-muted">{r.submitted}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
