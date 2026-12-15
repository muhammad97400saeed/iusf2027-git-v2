import type { Locale } from "@/lib/i18n/config";
import type { ContentBlock, SiteSettings } from "@/lib/data/types";
import { formatDateRange, formatDeadline } from "@/lib/format";

export const CONTENT_TOKENS = ["{abstract_word_limit}", "{project_word_limit}", "{deadline}", "{dates}", "{academic_year}"];

/** Returns the block text for a locale with {tokens} filled from settings. */
export function contentText(
  blocks: Record<string, ContentBlock>,
  key: string,
  locale: Locale,
  settings: SiteSettings,
): string {
  const block = blocks[key];
  if (!block) return "";
  const raw = (locale === "ar" ? block.value_ar : block.value_en) || block.value_en || block.value_ar || "";
  const vars: Record<string, string> = {
    abstract_word_limit: String(settings.abstract_word_limit),
    project_word_limit: String(settings.project_word_limit),
    deadline: formatDeadline(settings.abstract_deadline, locale),
    dates: formatDateRange(settings.start_date, settings.end_date, locale),
    academic_year: settings.academic_year ?? "",
  };
  return raw.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? vars[k] : m));
}

export type RichBlock = { type: "p"; text: string } | { type: "ul"; items: string[] };

/** Splits plain text into paragraphs (blank lines) and bullet lists ("- "). */
export function parseRichText(text: string): RichBlock[] {
  const blocks: RichBlock[] = [];
  for (const chunk of text.replace(/\r\n/g, "\n").split(/\n\s*\n/)) {
    const lines = chunk.split("\n").map((l) => l.trim()).filter(Boolean);
    if (lines.length === 0) continue;
    let paragraph: string[] = [];
    let list: string[] = [];
    const flushP = () => {
      if (paragraph.length) blocks.push({ type: "p", text: paragraph.join(" ") });
      paragraph = [];
    };
    const flushL = () => {
      if (list.length) blocks.push({ type: "ul", items: list });
      list = [];
    };
    for (const line of lines) {
      if (/^[-•]\s+/.test(line)) {
        flushP();
        list.push(line.replace(/^[-•]\s+/, ""));
      } else {
        flushL();
        paragraph.push(line);
      }
    }
    flushP();
    flushL();
  }
  return blocks;
}
