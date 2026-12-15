import type { SubmissionRow, SubmissionType } from "@/lib/data/admin";
import type { Dictionary } from "@/lib/i18n/dictionaries/en";
import { pick, type Locale } from "@/lib/i18n/config";
import { formatDateTime } from "@/lib/format";

export interface ExportTable {
  headers: string[];
  rows: (string | number)[][];
}

/** Flattens submissions into a sheet (one row per submission). */
export function submissionsTable(type: SubmissionType, rows: SubmissionRow[], t: Dictionary, locale: Locale): ExportTable {
  const c = t.admin.submissions.columns;
  const d = t.admin.detail;
  const headers = [
    c.reference,
    c.status,
    c.submitted,
    ...(type === "project" ? [c.title] : []),
    c.group,
    type === "project" ? c.faculties : c.faculty,
    c.theme,
    d.conferenceTheme,
    `${d.leader} — ${d.studentId}`,
    `${d.leader} — ${d.fullName}`,
    c.members,
    d.members,
    d.supervisor,
    d.whatsapp,
    ...(type === "project" ? [d.video, d.github] : []),
    type === "project" ? d.description : d.abstract,
    format(d.words, { n: "" }).trim(),
    d.language,
    d.notes,
  ];
  const sep = locale === "ar" ? "، " : ", ";
  const body = rows.map((r) => [
    r.reference_code,
    t.statuses[r.status],
    formatDateTime(r.submitted_at, locale),
    ...(type === "project" ? [r.title ?? ""] : []),
    r.group_name,
    r.faculties.map((f) => pick(f, "name", locale)).join(sep),
    pick(r.theme, "title", locale),
    r.theme.is_conference ? t.common.yes : t.common.no,
    r.leader?.student_id ?? "",
    r.leader?.full_name ?? "",
    r.member_count,
    (r.members ?? []).map((m) => `${m.student_id} — ${m.full_name}${m.is_leader ? ` [${d.leader}]` : ""}`).join("; "),
    r.supervisor_name,
    r.whatsapp,
    ...(type === "project" ? [r.video_url ?? "", r.github_url ?? ""] : []),
    r.text ?? "",
    r.word_count,
    r.locale === "ar" ? "العربية" : "English",
    r.admin_notes ?? "",
  ]);
  return { headers, rows: body };
}

/** One row per team member, for the second worksheet. */
export function membersTable(rows: SubmissionRow[], t: Dictionary): ExportTable {
  const d = t.admin.detail;
  const c = t.admin.submissions.columns;
  return {
    headers: [c.reference, c.group, d.studentId, d.fullName, d.leader],
    rows: rows.flatMap((r) =>
      (r.members ?? []).map((m) => [r.reference_code, r.group_name, m.student_id, m.full_name, m.is_leader ? t.common.yes : t.common.no]),
    ),
  };
}

function format(template: string, vars: Record<string, string | number>) {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** RFC 4180 CSV with a UTF-8 BOM so Excel opens Arabic text correctly. */
export function toCsv(table: ExportTable): string {
  const cell = (v: string | number) => {
    let s = String(v ?? "");
    // Neutralise spreadsheet formula injection.
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + [table.headers, ...table.rows].map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";
}
