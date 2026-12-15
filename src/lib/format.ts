import type { Locale } from "@/lib/i18n/config";

export const CONFERENCE_TIME_ZONE = "Africa/Cairo";

function intlLocale(locale: Locale) {
  // Arabic text with Latin digits keeps reference numbers and dates consistent.
  return locale === "ar" ? "ar-EG-u-nu-latn" : "en-GB";
}

function parseDateOnly(value: string): Date {
  // "2027-04-19" -> noon UTC to avoid any time-zone day shift.
  return new Date(`${value.slice(0, 10)}T12:00:00Z`);
}

export function formatDateOnly(value: string | null, locale: Locale): string {
  if (!value) return "";
  return new Intl.DateTimeFormat(intlLocale(locale), {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(parseDateOnly(value));
}

export function formatDateRange(start: string | null, end: string | null, locale: Locale): string {
  if (!start) return "";
  if (!end || end === start) return formatDateOnly(start, locale);
  const fmt = new Intl.DateTimeFormat(intlLocale(locale), {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  return fmt.formatRange(parseDateOnly(start), parseDateOnly(end));
}

/** Deadline date shown in conference (Cairo) time, e.g. "1 February 2027". */
export function formatDeadline(value: string | null, locale: Locale, withTime = false): string {
  if (!value) return "";
  return new Intl.DateTimeFormat(intlLocale(locale), {
    day: "numeric",
    month: "long",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" as const } : {}),
    timeZone: CONFERENCE_TIME_ZONE,
  }).format(new Date(value));
}

export function formatDateTime(value: string | null, locale: Locale): string {
  if (!value) return "";
  return new Intl.DateTimeFormat(intlLocale(locale), {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: CONFERENCE_TIME_ZONE,
  }).format(new Date(value));
}

/** Whole days remaining until the deadline (0 = the deadline is today), or null when passed. */
export function daysUntil(deadline: string | null, now: Date = new Date()): number | null {
  if (!deadline) return null;
  const end = new Date(deadline).getTime();
  if (Number.isNaN(end) || end < now.getTime()) return null;
  const dayKey = (d: Date) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: CONFERENCE_TIME_ZONE }).format(d);
  const a = new Date(`${dayKey(now)}T00:00:00Z`).getTime();
  const b = new Date(`${dayKey(new Date(end))}T00:00:00Z`).getTime();
  return Math.round((b - a) / 86_400_000);
}

export function isPast(deadline: string | null, now: Date = new Date()): boolean {
  return Boolean(deadline && new Date(deadline).getTime() < now.getTime());
}

/** "2027-04-19" as the Date that Prisma stores in a date column, or null if there is no such day. */
export function toDbDate(value: string): Date | null {
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && fromDbDate(date) === value ? date : null;
}

/** A date column read by Prisma (midnight UTC) as "2027-04-19". */
export function fromDbDate(value: Date | null): string | null {
  return value ? value.toISOString().slice(0, 10) : null;
}

/** Converts a timestamptz to the value of an <input type="datetime-local"> in Cairo time. */
export function toCairoLocalInput(value: string | null): string {
  if (!value) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: CONFERENCE_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(value));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  return `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}`;
}

/** Converts a Cairo-time datetime-local value back to an ISO timestamp. */
export function fromCairoLocalInput(value: string): string | null {
  if (!value) return null;
  const [date, time = "00:00"] = value.split("T");
  const guess = new Date(`${date}T${time}:00Z`);
  // Find the Cairo offset at that instant (handles daylight saving time).
  const asCairo = new Date(toCairoLocalInput(guess.toISOString()) + ":00Z");
  const offsetMs = asCairo.getTime() - guess.getTime();
  const result = new Date(guess.getTime() - offsetMs);
  // Keep seconds at :59 when the admin picks a whole minute like 23:59.
  if (time.endsWith(":59")) result.setUTCSeconds(59);
  return result.toISOString();
}
