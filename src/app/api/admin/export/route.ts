import { NextResponse, type NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { can, getAdminContext } from "@/lib/auth/admin";
import { cleanFilters, exportSubmissions } from "@/lib/data/admin";
import { dbError } from "@/lib/db/errors";
import { getDictionary } from "@/lib/i18n";
import { isLocale, type Locale } from "@/lib/i18n/config";
import { membersTable, submissionsTable, toCsv } from "@/lib/export";

export const dynamic = "force-dynamic";

/**
 * GET /api/admin/export?type=abstract|project&format=csv|xlsx&locale=en|ar
 *     [&q=&faculty=&theme=&status=&sort=]
 * Exports every submission matching the filters. Needs the permissions
 * submissions.view_all + submissions.export; runs as the signed-in admin, so
 * the database checks them again, masks contact data for roles without
 * submissions.view_contact and writes the export to the audit log.
 */
export async function GET(request: NextRequest) {
  const params = Object.fromEntries(request.nextUrl.searchParams);
  const type = params.type === "project" ? "project" : "abstract";
  const fmt = params.format === "xlsx" ? "xlsx" : "csv";
  const locale: Locale = isLocale(params.locale) ? params.locale : "en";

  const ctx = await getAdminContext();
  const allowed =
    ctx.admin && !ctx.admin.must_change_password && can(ctx.admin, "submissions.export") && can(ctx.admin, "submissions.view_all");
  if (!ctx.user || !allowed) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const t = getDictionary(locale);
  const filters = cleanFilters(params);
  let rows;
  try {
    ({ rows } = await exportSubmissions(ctx.db, type, filters));
  } catch (e) {
    const { code } = dbError("export", e);
    return NextResponse.json({ error: code === "42501" ? "forbidden" : "export_failed" }, { status: code === "42501" ? 403 : 500 });
  }
  const main = submissionsTable(type, rows, t, locale);
  const stamp = new Date().toISOString().slice(0, 10);
  const name = `iusf2027-${type === "project" ? "projects" : "abstracts"}-${stamp}`;
  const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };

  if (fmt === "csv") {
    return new NextResponse(toCsv(main), {
      headers: { ...headers, "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}.csv"` },
    });
  }

  const wb = new ExcelJS.Workbook();
  wb.creator = "IUSF 2027";
  wb.created = new Date();
  const addSheet = (title: string, table: { headers: string[]; rows: (string | number)[][] }) => {
    const ws = wb.addWorksheet(title, { views: [{ state: "frozen", ySplit: 1, rightToLeft: locale === "ar" }] });
    ws.addRow(table.headers);
    for (const r of table.rows) ws.addRow(r);
    const head = ws.getRow(1);
    head.font = { bold: true, color: { argb: "FFFFFFFF" } };
    head.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF654B99" } };
    head.alignment = { vertical: "middle", wrapText: true };
    ws.columns.forEach((col, i) => {
      const longest = Math.max(table.headers[i]?.length ?? 10, ...table.rows.slice(0, 200).map((r) => String(r[i] ?? "").length));
      col.width = Math.min(60, Math.max(12, longest + 2));
      col.alignment = { vertical: "top", wrapText: longest > 60 };
    });
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: table.headers.length } };
  };
  addSheet(type === "project" ? t.admin.submissions.projectsTitle : t.admin.submissions.abstractsTitle, main);
  addSheet(t.admin.detail.members, membersTable(rows, t));
  const buffer = await wb.xlsx.writeBuffer();
  return new NextResponse(Buffer.from(buffer), {
    headers: {
      ...headers,
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}.xlsx"`,
    },
  });
}
