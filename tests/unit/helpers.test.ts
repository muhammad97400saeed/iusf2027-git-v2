import { describe, expect, it } from "vitest";
import { parseRichText, contentText } from "@/lib/content";
import { daysUntil, formatDateRange, formatDeadline, fromCairoLocalInput, toCairoLocalInput } from "@/lib/format";
import { toCsv } from "@/lib/export";
import { FALLBACK_SETTINGS } from "@/lib/data/types";
import { FACULTY_DISPLAY_ORDER, sortForDisplay } from "@/lib/faculty-order";

describe("rich text", () => {
  it("splits paragraphs and bullet lists", () => {
    expect(parseRichText("One\ntwo\n\n- a\n- b\nAfter")).toEqual([
      { type: "p", text: "One two" },
      { type: "ul", items: ["a", "b"] },
      { type: "p", text: "After" },
    ]);
  });
  it("fills content tokens from settings", () => {
    const blocks = { k: { key: "k", group_name: "g", label: "", help_text: null, value_en: "Up to {abstract_word_limit} words by {deadline}", value_ar: "", multiline: false, sort_order: 0 } };
    expect(contentText(blocks, "k", "en", FALLBACK_SETTINGS)).toBe("Up to 250 words by 20 March 2027");
    expect(contentText(blocks, "missing", "en", FALLBACK_SETTINGS)).toBe("");
  });
});

describe("dates (Cairo time)", () => {
  it("formats the forum dates", () => {
    expect(formatDateRange("2027-04-19", "2027-04-20", "en")).toMatch(/^19\s?–\s?20 April 2027$/);
    expect(formatDateRange("2027-04-19", "2027-04-20", "ar")).toMatch(/أبريل/);
    expect(formatDateRange("2027-04-20", "2027-04-20", "en")).toBe("20 April 2027");
    expect(formatDateRange("2027-04-20", "2027-04-20", "ar")).toBe("20 أبريل 2027");
    expect(formatDeadline("2027-03-20T21:59:59Z", "en")).toBe("20 March 2027");
    expect(formatDeadline("2027-03-20T21:59:59Z", "ar")).toBe("20 مارس 2027");
  });
  it("counts days left until the deadline", () => {
    expect(daysUntil("2027-03-20T21:59:59Z", new Date("2027-03-19T10:00:00Z"))).toBe(1);
    expect(daysUntil("2027-03-20T21:59:59Z", new Date("2027-03-20T20:00:00Z"))).toBe(0);
    expect(daysUntil("2027-03-20T21:59:59Z", new Date("2027-03-21T00:00:00Z"))).toBeNull();
  });
  it("round-trips the admin deadline input", () => {
    expect(toCairoLocalInput("2027-03-20T21:59:59Z")).toBe("2027-03-20T23:59");
    expect(fromCairoLocalInput("2027-03-20T23:59")).toBe("2027-03-20T21:59:59.000Z");
    // Summer time (UTC+3) is handled too
    expect(fromCairoLocalInput(toCairoLocalInput("2027-07-01T12:00:00Z"))).toBe("2027-07-01T12:00:00.000Z");
  });
});

describe("CSV export", () => {
  it("adds a BOM, escapes quotes/commas and neutralises formulas", () => {
    const csv = toCsv({ headers: ["a", "b"], rows: [["x,y", '=HYPERLINK("evil")'], ["نص عربي", 3]] });
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toContain('"x,y"');
    expect(csv).toContain(`"'=HYPERLINK(""evil"")"`);
    expect(csv).toContain("نص عربي,3");
  });
});

describe("faculty display order", () => {
  const stored = ["computers-it", "engineering", "physical-therapy", "dentistry", "pharmacy", "nursing", "business-economics", "arts"];
  it("shows the eight faculties in the fixed order, whatever the stored order", () => {
    expect(sortForDisplay(stored.map((slug) => ({ slug }))).map((f) => f.slug)).toEqual([
      "physical-therapy", "arts", "nursing", "computers-it", "engineering", "business-economics", "dentistry", "pharmacy",
    ]);
    expect(sortForDisplay([...stored].reverse().map((slug) => ({ slug }))).map((f) => f.slug)).toEqual([...FACULTY_DISPLAY_ORDER]);
  });
  it("puts unlisted faculties last, in their stored order, without changing the input", () => {
    const input = [{ slug: "new-b" }, { slug: "pharmacy" }, { slug: "new-a" }, { slug: "arts" }];
    expect(sortForDisplay(input).map((f) => f.slug)).toEqual(["arts", "pharmacy", "new-b", "new-a"]);
    expect(input.map((f) => f.slug)).toEqual(["new-b", "pharmacy", "new-a", "arts"]);
  });
});
