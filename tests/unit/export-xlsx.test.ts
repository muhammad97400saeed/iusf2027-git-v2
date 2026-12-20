import { describe, expect, it } from "vitest";
import { strFromU8, unzipSync } from "fflate";
import { toXlsx, type ExportTable } from "@/lib/export";

/** The Excel export: what the admin "Export Excel" button downloads. */
const main: ExportTable = {
  headers: ["Reference", "Members", "Notes"],
  rows: [
    ["IUSF27-P-0001", 3, '=HYPERLINK("http://evil")'],
    ["IUSF27-P-0002", 0, "نص عربي & <b>"],
  ],
};
const members: ExportTable = { headers: ["Reference", "Name"], rows: [] };

async function workbook(rightToLeft: boolean) {
  const bytes = await toXlsx(
    [
      { title: "المشروعات المشتركة", table: main },
      { title: "Members: A/B [all]", table: members },
    ],
    { rightToLeft },
  );
  expect(bytes.subarray(0, 2).toString()).toBe("PK"); // a zip, as .xlsx files are
  const files = unzipSync(new Uint8Array(bytes));
  return (name: string) => {
    expect(files[name], name).toBeDefined();
    return strFromU8(files[name]);
  };
}

describe("toXlsx", () => {
  it("writes one worksheet per table, with names Excel accepts", async () => {
    const read = await workbook(false);
    const book = read("xl/workbook.xml");
    expect(book).toContain('name="المشروعات المشتركة"');
    expect(book).toContain('name="Members  A B  all"'); // \ / ? * [ ] : are not allowed
    expect(read("docProps/core.xml")).toContain("IUSF 2027");
  });

  it("freezes the header row and adds filter buttons over the whole table", async () => {
    const read = await workbook(false);
    const sheet1 = read("xl/worksheets/sheet1.xml");
    expect(sheet1).toMatch(/<pane [^>]*ySplit="1"[^>]*state="frozen"/);
    expect(sheet1).toContain('<autoFilter ref="A1:C3"/>');
    expect(read("xl/worksheets/sheet2.xml")).toContain('<autoFilter ref="A1:B1"/>'); // header only when empty
  });

  it("uses right-to-left sheets only for Arabic", async () => {
    expect((await workbook(true))("xl/worksheets/sheet1.xml")).toContain('rightToLeft="1"');
    expect((await workbook(false))("xl/worksheets/sheet1.xml")).not.toContain("rightToLeft");
  });

  it("styles the header bold, white on the forum purple", async () => {
    const styles = (await workbook(false))("xl/styles.xml");
    expect(styles).toContain("<b/>");
    expect(styles).toContain('<color rgb="FFFFFFFF"/>');
    expect(styles).toContain('<fgColor rgb="FF654B99"/>');
  });

  it("writes numbers as numbers and never creates formulas", async () => {
    const read = await workbook(false);
    const sheet1 = read("xl/worksheets/sheet1.xml");
    expect(sheet1).toMatch(/<c r="B2"(?![^>]*t="s")[^>]*><v>3<\/v><\/c>/);
    expect(sheet1).not.toContain("<f>");
    const strings = read("xl/sharedStrings.xml");
    expect(strings).toContain('<t>=HYPERLINK("http://evil")</t>'); // stored as text
    expect(strings).toContain("<t>نص عربي &amp; &lt;b&gt;</t>"); // escaped, so the XML stays valid
  });

  it("sizes columns from their content, between 12 and 60 characters", async () => {
    const sheet1 = (await workbook(false))("xl/worksheets/sheet1.xml");
    expect(sheet1).toContain('<col min="1" max="1" width="15" customWidth="1"/>'); // "IUSF27-P-0001" + 2
    expect(sheet1).toContain('<col min="2" max="2" width="12" customWidth="1"/>'); // at least 12
  });
});
