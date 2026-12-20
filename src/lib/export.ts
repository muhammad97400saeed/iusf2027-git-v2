import writeXlsxFile, { type Row, type Sheet } from "write-excel-file/node";
import { meta } from "write-excel-file/features";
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
    c.themes,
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
    r.themes.map((th) => pick(th, "title", locale)).join(" | "),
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

/** Excel limits a sheet name to 31 characters and forbids \ / ? * [ ] : */
function sheetName(title: string) {
  return title.replace(/[\\/?*[\]:]/g, " ").trim().slice(0, 31) || "Sheet";
}

/**
 * Excel workbook with one worksheet per table: a bold header row in the forum
 * colour, frozen and with filter buttons; right-to-left sheets for Arabic.
 * Values are written as text or numbers, never as formulas.
 */
export async function toXlsx(sheets: { title: string; table: ExportTable }[], opts: { rightToLeft: boolean }): Promise<Buffer> {
  const book: Sheet<Buffer>[] = sheets.map(({ title, table }) => {
    const longest = table.headers.map((h, i) =>
      Math.max(h.length, ...table.rows.slice(0, 200).map((r) => String(r[i] ?? "").length)),
    );
    const header: Row = table.headers.map((h) => ({
      value: h,
      fontWeight: "bold",
      textColor: "#FFFFFF",
      backgroundColor: "#654B99",
      alignVertical: "center",
      wrap: true,
    }));
    const body: Row[] = table.rows.map((r) =>
      table.headers.map((_, i) => ({ value: r[i] ?? "", alignVertical: "top", wrap: longest[i] > 60 })),
    );
    return {
      sheet: sheetName(title),
      data: [header, ...body],
      columns: longest.map((n) => ({ width: Math.min(60, Math.max(12, n + 2)) })),
      stickyRowsCount: 1,
      rightToLeft: opts.rightToLeft,
      // `autoFilter: true` needs object rows; with arrays the range is explicit.
      autoFilter: { from: { row: 1, column: 1 }, to: { row: body.length + 1, column: table.headers.length } },
    };
  });
  return writeXlsxFile(book, { features: [meta({ creator: "IUSF 2027", created: new Date() })] }).toBuffer();
}
