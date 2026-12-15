export const locales = ["en", "ar"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "en";
export const LOCALE_COOKIE = "NEXT_LOCALE";

export function isLocale(value: string | undefined | null): value is Locale {
  return value === "en" || value === "ar";
}

export function dirFor(locale: Locale): "ltr" | "rtl" {
  return locale === "ar" ? "rtl" : "ltr";
}

export function otherLocale(locale: Locale): Locale {
  return locale === "ar" ? "en" : "ar";
}

/** Picks the field for the active locale, falling back to the other language. */
export function pick(row: object, base: string, locale: Locale): string {
  const record = row as Record<string, unknown>;
  const primary = record[`${base}_${locale}`];
  if (typeof primary === "string" && primary.trim() !== "") return primary;
  const fallback = record[`${base}_${otherLocale(locale)}`];
  return typeof fallback === "string" ? fallback : "";
}

/** Replaces {name} placeholders. */
export function format(template: string, vars: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    key in vars ? String(vars[key]) : match,
  );
}
