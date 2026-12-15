/**
 * Text helpers shared by the browser, the server actions and the tests.
 * The word counter must stay identical to private.word_count() in
 * supabase/migrations/20261212000300_functions.sql.
 *
 * JavaScript's \s already covers U+00A0, U+1680, U+2000–U+200A, U+2028,
 * U+2029, U+202F, U+205F, U+3000 and U+FEFF; U+200B (zero-width space) is
 * added explicitly.
 */
const SEPARATORS = /[\s​]+/g;

export function normalizeSpace(value: string | null | undefined): string {
  return (value ?? "").replace(SEPARATORS, " ").trim();
}

export function countWords(value: string | null | undefined): number {
  const normalized = normalizeSpace(value);
  return normalized === "" ? 0 : normalized.split(" ").length;
}

/** Normalises a WhatsApp number the same way private.normalize_phone() does. */
export function normalizePhone(value: string | null | undefined): string {
  return (value ?? "").replace(/[\s().-]/g, "").replace(/^00/, "+");
}

/** Builds a wa.me link; local Egyptian numbers (01xxxxxxxxx) get +20. */
export function whatsappLink(phone: string, defaultCountryCode = "20"): string {
  let digits = normalizePhone(phone).replace(/^\+/, "");
  if (/^0\d{9,10}$/.test(digits)) digits = defaultCountryCode + digits.slice(1);
  return `https://wa.me/${digits}`;
}

/** Normalises a GitHub repository URL the same way submit_project() does. */
export function normalizeGithubUrl(value: string): string {
  let url = value.trim();
  if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`;
  url = url.replace(/^http:\/\//i, "https://");
  return url.replace(/\/+$/, "").replace(/\.git$/i, "");
}

/** Adds https:// when a URL was typed without a scheme. */
export function normalizeUrl(value: string): string {
  const url = value.trim();
  if (url && !/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) return `https://${url}`;
  return url;
}
