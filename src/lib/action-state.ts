import { isLocale, type Locale } from "@/lib/i18n/config";

/** Result shape returned by every admin server action (consumed by useActionState). */
export interface ActionState {
  ok: boolean;
  message: string;
  fieldErrors?: Record<string, string>;
  /** Changes on every response so the UI can re-announce identical messages. */
  ts: number;
  data?: Record<string, unknown>;
}

export const initialActionState: ActionState = { ok: false, message: "", ts: 0 };

export function done(message: string, data?: Record<string, unknown>): ActionState {
  return { ok: true, message, ts: Date.now(), data };
}
export function failed(message: string, fieldErrors?: Record<string, string>): ActionState {
  return { ok: false, message, fieldErrors, ts: Date.now() };
}

export function localeOf(form: FormData): Locale {
  const v = String(form.get("locale") ?? "");
  return isLocale(v) ? v : "en";
}

export const str = (form: FormData, key: string, max = 20000) => String(form.get(key) ?? "").trim().slice(0, max);
export const optStr = (form: FormData, key: string, max = 20000) => {
  const v = str(form, key, max);
  return v === "" ? null : v;
};
export const bool = (form: FormData, key: string) => form.get(key) === "on" || form.get(key) === "true";
export const int = (form: FormData, key: string, fallback = 0) => {
  const n = Number.parseInt(String(form.get(key) ?? ""), 10);
  return Number.isFinite(n) ? n : fallback;
};
export const lines = (form: FormData, key: string) =>
  str(form, key)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 30);
